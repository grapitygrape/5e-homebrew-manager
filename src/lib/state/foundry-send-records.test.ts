/**
 * What the app notes of a send that keeps edits, beside the other things that
 * change the same records: a world opened at another address, an update, an
 * undo, and a document Foundry can't load.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyOverlay, type IntakeOverlay } from '../engine/intake/index.ts';
import type { ExportOutcome } from '../foundry-export.ts';
import type { TickedSend } from '../foundry-send.ts';
import type { Obj } from '../util.ts';
import { disk, fakeApi, readableWorld, resetDisk } from './fake-world.ts';

vi.mock(
  '#lib/api/index.ts',
  async () => (await import('./fake-world.ts')).fakeApi,
);

const { sendBook, sendTicked } = await import('../foundry-send.ts');
const { compareEntry, editsFrom } = await import('../foundry-compare.ts');
const { noteVersion, updateEntry } = await import('../foundry-update.ts');
const { undoOf, undoUpdate } = await import('../foundry-undo.ts');
const { editsLost } = await import('../foundry-keep.ts');
const { isOtherVersion } = await import('../engine/foundry/send-log.ts');
const { versionHash } = await import('../engine/foundry/send-rows.ts');
const { SENDS } = await import('../engine/foundry/held-docs.ts');

const S = 'TestBook';
const ADDRESS = 'g|http://localhost:30000';
/** The world as it was kept before its bridge said its own id, as it is now, and by its id alone. */
const THERE = { key: ADDRESS, name: 'Greyhollow' };
const HERE = { key: 'uid', name: 'Greyhollow', was: ADDRESS };
const BY_ID = { key: 'uid', name: 'Greyhollow' };

const spell = (name: string, text: string): Obj => ({
  name,
  source: S,
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [text],
  classes: { fromClassList: [{ name: 'Chandler', source: S }] },
});
const feature = (name: string, level: number): Obj => ({
  name,
  source: S,
  className: 'Chandler',
  classSource: S,
  level,
  entries: ['You drip wax.'],
});
/** A class whose spells have a page in the Spell Lists journal, which feats go with too. */
const book = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
  class: [
    {
      name: 'Chandler',
      source: S,
      hd: { number: 1, faces: 8 },
      proficiency: ['int', 'wis'],
      spellcastingAbility: 'int',
      casterProgression: 'full',
      classFeatures: [`Wick|Chandler|${S}|1`, `Glow|Chandler|${S}|2`],
    },
  ],
  classFeature: [feature('Wick', 1), feature('Glow', 2)],
  spell: [spell('Spark', 'It is hot.'), spell('Bloom', 'It grows.')],
  feat: [{ name: 'Waxy', source: S, entries: ['You are waxy.'] }],
});

let w: ReturnType<typeof readableWorld>;
let overlay: IntakeOverlay;
beforeEach(() => {
  resetDisk();
  w = readableWorld(book());
  overlay = emptyOverlay();
  w.io.intake = async () => overlay;
});

const inFile = (prop: string, name: string): Obj =>
  (w.file.brew[prop] as Obj[]).find((e) => e.name === name)!;
const rows = () => sendBook(w.file.brew, []).rows;
const idOf = (name: string): string => rows().find((r) => r.name === name)!.id;
const texts = (name: string): string[] =>
  w
    .named(name)
    .map((d) => String(((d.system as Obj).description as Obj).value));
const EDIT = '<p>As the GM wrote it.</p>';
const edit = (name: string, value = EDIT) =>
  w.edit(
    name,
    (d) => void (((d.system as Obj).description as Obj).value = value),
  );
const say = (prop: string, name: string, text: string) =>
  void (inFile(prop, name).entries = [text]);
const reachTo = (name: string, amount: number) =>
  void (inFile('spell', name).range = {
    type: 'point',
    distance: { type: 'feet', amount },
  });
const contents = () => JSON.stringify([...w.docs]);
const lineOf = (name: string, world = THERE) =>
  disk.log.worlds[world.key]?.rows[idOf(name)];

const send = (
  names: string[] | 'all',
  more: Partial<TickedSend> = {},
): Promise<ExportOutcome> =>
  sendTicked(
    {
      file: 'f',
      clientId: 'c',
      clear: false,
      world: THERE,
      ticked: names === 'all' ? names : new Set(names.map(idOf)),
      ...more,
    },
    w.io,
  );
const target = (name: string, world: TickedSend['world'] = THERE) => ({
  file: 'f',
  clientId: 'c',
  world,
  row: idOf(name),
});
/** Foundry closes between the delete and the create of the first write. */
const closing = async (doing: () => Promise<unknown>) => {
  w.hooks.deleted = () => void (w.state.closed = true);
  await expect(doing()).rejects.toThrow('Foundry went away.');
  w.hooks.deleted = () => undefined;
  w.state.closed = false;
};
/** A send that lost an edited spell. */
const losing = async (name: string, world: TickedSend['world']) => {
  await send([name], { world });
  edit(name);
  reachTo(name, 120);
  await closing(() => send([name], { world }));
  expect(w.named(name)).toEqual([]);
};
const heldIn = (world: { key: string }) =>
  Object.values(disk.undo[`${world.key} ${SENDS}`]?.before ?? {}).map(
    (d) => d!.name,
  );

describe("a world's two addresses", () => {
  it('what a send lost at the one comes back at the other, with its edits', async () => {
    await losing('Bloom', THERE);
    const out = await send(['Bloom'], { world: HERE });
    expect(out.left?.map((l) => [l.name, l.why])).toEqual([
      ['Bloom', expect.stringContaining('stopped partway')],
    ]);
    expect(await undoUpdate(target('Bloom', HERE), {}, w.io)).toBe('done');
    expect(texts('Bloom')).toEqual([EDIT]);
    expect(heldIn(HERE)).toEqual([]);
  });

  it("a part saved from the one is that part at the other, and isn't added again", async () => {
    await send(['Bloom'], { world: THERE });
    const parts = () =>
      Object.values(
        (w.named('Bloom')[0].system as Obj).activities as Obj,
      ).filter((a) => (a as Obj).name === 'Prune');
    w.edit('Bloom', (d) => {
      ((d.system as Obj).activities as Obj).abcdefghijklmnop = {
        _id: 'abcdefghijklmnop',
        type: 'utility',
        name: 'Prune',
      };
    });
    const c = await compareEntry(target('Bloom', THERE), w.io);
    await fakeApi.changeSavedEdits('f', { add: editsFrom(c, c.added) });
    const moved = await compareEntry(target('Bloom', HERE), w.io);
    expect([moved.differences, moved.added]).toEqual([[], []]);
    await updateEntry(moved, {}, w.io);
    reachTo('Bloom', 60);
    await send(['Bloom'], { world: HERE });
    expect(parts()).toHaveLength(1);
  });

  it('each lost one: both come back', async () => {
    await losing('Bloom', THERE);
    await losing('Spark', BY_ID);
    for (const name of ['Bloom', 'Spark'])
      expect(await undoUpdate(target(name, HERE), {}, w.io)).toBe('done');
    expect([texts('Bloom'), texts('Spark')]).toEqual([[EDIT], [EDIT]]);
    expect(Object.keys(disk.undo).filter((at) => at.startsWith('g|'))).toEqual(
      [],
    );
  });

  it('merged while a send runs, that send neither drops what the other lost nor keeps its own', async () => {
    await losing('Bloom', THERE);
    await send(['Spark'], { world: BY_ID });
    reachTo('Spark', 60);
    let held: unknown[] = [];
    w.hooks.before = (action) => {
      if (action !== 'write' || held.length) return;
      held = heldIn(BY_ID);
      void fakeApi.getSendLog('f', HERE);
    };
    await send(['Spark'], { world: BY_ID });
    w.hooks.before = () => undefined;
    expect(held).toEqual(['Spark']);
    expect(heldIn(BY_ID)).toEqual(['Bloom']);
    await undoUpdate(target('Bloom', HERE), {}, w.io);
    expect(texts('Bloom')).toEqual([EDIT]);
  });

  describe.each([true, false])(
    'merged before the first write, once a send has looked for lost ones (logged: %s)',
    (isLogged) => {
      it.each([
        ['a send', ['Bloom'], {}],
        ['a send that replaces', ['Bloom'], { existing: 'replace' }],
        ['a send that empties first', 'all', { clear: true }],
      ] as [string, string[] | 'all', Partial<TickedSend>][])(
        '%s stops, and the edit stays kept',
        async (_, names, more) => {
          await send('all');
          await losing('Bloom', THERE);
          if (!isLogged) disk.log = { ...disk.log, worlds: {} };
          const at = { file: 'f', clientId: 'c', world: THERE };
          const { stamps } = await editsLost(
            { ...at, rows: 'all', emptied: true },
            {},
            w.io,
          );
          const before = contents();
          w.hooks.before = (action) => {
            if (action !== 'read') return;
            w.hooks.before = () => undefined;
            void fakeApi.getSendLog('f', HERE);
          };
          await expect(
            send(names, { ...more, ...(more.clear && { asked: stamps }) }),
          ).rejects.toThrow('so nothing was written to Foundry. Try again.');
          expect(contents()).toBe(before);
          expect(heldIn(HERE)).toEqual(['Bloom']);
          const out = await send(['Bloom'], { world: HERE });
          expect(out.left?.map((l) => l.name)).toContain('Bloom');
          await undoUpdate(target('Bloom', HERE), {}, w.io);
          expect(texts('Bloom')).toEqual([EDIT]);
        },
      );
    },
  );

  it('merged once a send has read the log, it stops before it asks what only the records tell', async () => {
    await send('all');
    await losing('Bloom', THERE);
    edit('Spark');
    const { read } = w.io;
    w.io.read = async (file) => {
      await fakeApi.getSendLog('f', HERE);
      return read(file);
    };
    await expect(send(['Bloom', 'Spark'])).rejects.toThrow('Try again.');
    w.io.read = read;
    const out = await send(['Bloom', 'Spark'], { world: HERE });
    expect(out.asks).toBeUndefined();
    expect(out.left?.map((l) => l.name)).toEqual(['Bloom']);
    expect(texts('Spark')).toEqual([EDIT]);
  });

  it('merged while an Undo of a lost one runs, it stops, and the next press goes on', async () => {
    // The entry was updated at the first address, so there is an undo file there too.
    await send(['Bloom'], { world: THERE });
    reachTo('Bloom', 60);
    const c = await compareEntry(target('Bloom', THERE), w.io);
    await updateEntry(c, {}, w.io);
    w.remove('Bloom');
    disk.log.worlds = {};
    await losing('Bloom', BY_ID);
    let merged: Promise<unknown> | undefined;
    w.hooks.before = (action) => {
      if (action === 'write') merged ??= fakeApi.getSendLog('f', HERE);
    };
    await expect(undoUpdate(target('Bloom', BY_ID), {}, w.io)).rejects.toThrow(
      'Try Undo again',
    );
    w.hooks.before = () => undefined;
    expect(await undoUpdate(target('Bloom', HERE), {}, w.io)).toBe('done');
    expect(texts('Bloom')).toEqual([EDIT]);
  });
});

it("Undo puts back what a send lost first, then the entry's own update", async () => {
  await send(['Bloom']);
  reachTo('Bloom', 60);
  await updateEntry(await compareEntry(target('Bloom'), w.io), {}, w.io);
  const updated = (await undoOf(target('Bloom'), w.io))!.at;
  edit('Bloom');
  reachTo('Bloom', 90);
  await new Promise((go) => setTimeout(go, 2));
  await closing(() => send(['Bloom']));
  const lost = (await undoOf(target('Bloom'), w.io))!;
  expect(lost.at > updated).toBe(true);
  expect(await undoUpdate(target('Bloom'), {}, w.io)).toBe('done');
  expect(texts('Bloom')).toEqual([EDIT]);
  expect((await undoOf(target('Bloom'), w.io))!.at).toBe(updated);
  // The edit came after the update, so it's asked about.
  expect(await undoUpdate(target('Bloom'), {}, w.io)).toBe('changed');
  await undoUpdate(target('Bloom'), { evenIfChanged: true }, w.io);
  expect(texts('Bloom')[0]).toContain('It grows.');
});

describe('the note that something prepared may be there', () => {
  /** Something is prepared for these entries, for a part of each. */
  const prepare = (...names: string[]) => {
    const all = rows().filter((r) => names.includes(r.name));
    overlay = {
      ...emptyOverlay(),
      records: Object.fromEntries(
        all.map((r) => [
          r.records[0],
          { id: r.records[0], key: {}, side: { array: 'none', entry: {} } },
        ]),
      ),
    } as unknown as IntakeOverlay;
  };

  it('a send that asks first leaves the log as it was', async () => {
    await send(['Bloom']);
    disk.copies = {};
    edit('Bloom');
    prepare('Bloom');
    const log = structuredClone(disk.log);
    expect((await send(['Bloom'])).asks?.why).toBe('no-copy');
    expect(disk.log).toEqual(log);
  });

  it('is on the line before the first write of a send that merges', async () => {
    await send(['Bloom', 'Spark']);
    const before = lineOf('Bloom');
    expect(before.prepared).toBe(false);
    prepare('Bloom');
    edit('Bloom');
    reachTo('Bloom', 60);
    await closing(() => send(['Bloom', 'Spark']));
    expect(lineOf('Bloom')).toEqual({ ...before, prepared: true });
    expect(lineOf('Spark').prepared).toBe(false);
  });

  it('stays when Foundry takes only part, and a line that is written says what went', async () => {
    await send(['Chandler', 'Bloom']);
    const before = lineOf('Chandler');
    prepare('Chandler', 'Bloom');
    say('classFeature', 'Wick', 'You glow.');
    say('classFeature', 'Glow', 'You glow more.');
    w.refuse.add('Glow');
    await send(['Chandler', 'Bloom']);
    expect(lineOf('Chandler')).toEqual({ ...before, prepared: true });
    // Nothing went of this one, so nothing prepared is there.
    expect(lineOf('Bloom').prepared).toBe(false);
  });

  it('is on every line whose entry the Spell Lists journal can carry something of', async () => {
    await send('all');
    prepare('Chandler', 'Waxy', 'Bloom');
    const docs = () =>
      JSON.stringify(['Chandler', 'Wick', 'Glow', 'Waxy'].flatMap(w.named));
    const before = docs();
    inFile('spell', 'Bloom').classes = {};
    await send('all');
    expect(docs()).toBe(before);
    expect(['Chandler', 'Waxy'].map((n) => lineOf(n).prepared)).toEqual([
      true,
      true,
    ]);
  });

  it('goes once the entry was deleted there and is sent as text', async () => {
    prepare('Bloom');
    await send(['Bloom', 'Spark']);
    expect(lineOf('Bloom').prepared).toBe(true);
    prepare();
    reachTo('Bloom', 60);
    await send(['Bloom', 'Spark']);
    expect(lineOf('Bloom').prepared).toBe(true);
    w.remove('Bloom');
    await send(['Bloom', 'Spark']);
    expect(lineOf('Bloom').prepared).toBe(false);
  });

  it('when it cannot be saved, nothing is written or emptied', async () => {
    await send('all');
    prepare('Bloom');
    reachTo('Bloom', 60);
    const before = contents();
    const copies = structuredClone(disk.copies);
    disk.noLog = true;
    for (const more of [{}, { existing: 'replace' }, { clear: true }] as const)
      await expect(send('all', more)).rejects.toThrow('The disk is full.');
    expect(contents()).toBe(before);
    expect(disk.copies).toEqual(copies);
  });
});

describe("a document Foundry has and can't load", () => {
  const WHY =
    "Foundry has Bloom, but can't read it. Open it in Foundry or delete it there, then try again.";

  beforeEach(async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    w.unreadable.add('Bloom');
    reachTo('Bloom', 60);
    reachTo('Spark', 60);
  });
  const isLeft = () => {
    expect(texts('Bloom')).toEqual([EDIT]);
    expect(JSON.stringify(w.named('Spark'))).toContain('"value":"60"');
    expect(heldIn(THERE)).toEqual([]);
  };

  it('is left and named by a send that merges', async () => {
    const out = await send(['Bloom', 'Spark']);
    expect(out.left).toEqual([{ row: idOf('Bloom'), name: 'Bloom', why: WHY }]);
    isLeft();
  });

  it.each([{}, { asked: {} }])(
    'and by Replace everything (%o)',
    async ({ asked }) => {
      const id = String(w.named('Bloom')[0]._id);
      if (asked) w.remove('Spark');
      const out = await send(['Bloom', 'Spark'], {
        existing: 'replace',
        asked,
      });
      expect(out.packs.flatMap((p) => p.failed)).toEqual([
        { id, name: 'Bloom', error: WHY },
      ]);
      isLeft();
    },
  );

  it('and by Replace for that entry', async () => {
    const out = await send(['Bloom'], { existing: 'replace', one: true });
    expect(out.packs.flatMap((p) => p.failed).map((f) => f.error)).toEqual([
      WHY,
    ]);
    expect(texts('Bloom')).toEqual([EDIT]);
  });
});

describe('what book and rules an entry went with', () => {
  const isOther = (name: string) => {
    const row = rows().find((r) => r.name === name)!;
    return isOtherVersion(row, versionHash(row, overlay), lineOf(name));
  };
  const rulesOf = (name: string) =>
    ((w.named(name)[0].system as Obj).source as Obj).rules;
  /** The file is for the other rules now. */
  const otherRules = () =>
    void ((w.file.brew._meta as Obj).edition =
      rulesOf('Bloom') === '2014' ? 'one' : 'classic');

  it.each([{}, { one: true }, { existing: 'replace', one: true }] as const)(
    'is noted by a send that finds the entry there (%o)',
    async (more) => {
      await send(['Bloom']);
      const before = rulesOf('Bloom');
      otherRules();
      expect(isOther('Bloom')).toBe(true);
      await send(['Bloom'], more);
      expect(rulesOf('Bloom')).not.toBe(before);
      expect(isOther('Bloom')).toBe(false);
    },
  );

  it('a send that merges keeps the edit, and a line that noted none stands', async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    delete lineOf('Spark').source;
    otherRules();
    expect([isOther('Bloom'), isOther('Spark')]).toEqual([true, false]);
    await send(['Bloom']);
    expect(texts('Bloom')).toEqual([EDIT]);
    expect([isOther('Bloom'), isOther('Spark')]).toEqual([false, false]);
  });
});

it('a version is noted after a send that left the entry, once someone made its change there', async () => {
  await send(['Bloom']);
  reachTo('Bloom', 60);
  const reach = () =>
    ((w.named('Bloom')[0].system as Obj).range as Obj).value as string;
  let reads = 0;
  w.hooks.before = (action) => {
    // Between the comparison and the write.
    if (action === 'read' && ++reads === 2) edit('Bloom');
  };
  const out = await send(['Bloom']);
  w.hooks.before = () => undefined;
  expect(out.packs.flatMap((p) => p.failed).map((f) => f.name)).toEqual([
    'Bloom',
  ]);
  const hash = lineOf('Bloom').hash;
  w.edit('Bloom', (d) => void (((d.system as Obj).range as Obj).value = '60'));
  const before = contents();
  const c = await compareEntry(target('Bloom'), w.io);
  expect(await noteVersion(c, w.io)).toBeNull();
  expect(contents()).toBe(before);
  expect(lineOf('Bloom').hash).not.toBe(hash);
  // The next change goes, and the edit stays one.
  reachTo('Bloom', 90);
  const next = await send(['Bloom']);
  expect([texts('Bloom'), reach()]).toEqual([[EDIT], '90']);
  expect(next.kept?.map((k) => k.name)).toEqual(['Bloom']);
});

it('a part saved in the app stays one part when the entry goes anew after it was deleted', async () => {
  await send(['Bloom', 'Spark']);
  w.edit('Bloom', (d) => {
    (d.system as Obj).activities = {
      abcdefghijklmnop: {
        _id: 'abcdefghijklmnop',
        type: 'utility',
        name: 'Prune',
      },
    };
  });
  const c = await compareEntry(target('Bloom'), w.io);
  expect(c.added).toHaveLength(1);
  await fakeApi.changeSavedEdits('f', { add: editsFrom(c, c.added) });
  await updateEntry(await compareEntry(target('Bloom'), w.io), {}, w.io);
  const idsFrom = async () =>
    Object.values((await compareEntry(target('Bloom'), w.io)).since)[0];
  const were = await idsFrom();
  w.remove('Bloom');
  await send(['Bloom', 'Spark']);
  // The new document's parts got their ids now.
  expect((await idsFrom()) > were).toBe(true);
  const again = await compareEntry(target('Bloom'), w.io);
  expect([again.differences, again.added]).toEqual([[], []]);
  const { activities } = w.named('Bloom')[0].system as Obj;
  const pruning = Object.values(activities as Obj).filter(
    (a) => (a as Obj).name === 'Prune',
  );
  expect(pruning).toHaveLength(1);
});
