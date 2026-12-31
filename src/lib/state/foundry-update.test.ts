/**
 * lib/foundry-update.ts against a fake world that answers as bridge 1.20.0
 * does: what an entry's update lists, writes and keeps, also when it stops
 * halfway, and what undoing it puts back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Added, Difference, Pick } from '../engine/foundry/doc-merge.ts';
import { snapshotFiles } from '../engine/build/snapshot.ts';
import type { SavedEdit } from '../engine/foundry/saved-edits.ts';
import { unstamped } from '../engine/foundry/entry-merge.ts';
import { inEffect, mayBeLost } from '../engine/foundry/entry-undo.ts';
import { inWorld } from '../engine/foundry/send-log.ts';
import { versionHash } from '../engine/foundry/send-rows.ts';
import { emptyOverlay } from '../engine/intake/overlay.ts';
import type { EntryComparison } from '../foundry-compare.ts';
import type { ExportIo } from '../foundry-export.ts';
import type { ModuleIo } from '../foundry-module-export.ts';
import type { Obj } from '../util.ts';
import { disk, fakeApi, readableWorld, resetDisk, world } from './fake-world.ts';

vi.mock(
  '#lib/api/index.ts',
  async () => (await import('./fake-world.ts')).fakeApi,
);

const { buildForWorld } = await import('../foundry-export.ts');
const { readPresent, sendBook, sendTicked } =
  await import('../foundry-send.ts');
const { compareEntry, editFrom, editsFrom } =
  await import('../foundry-compare.ts');
const { undoOf, undoUpdate } = await import('../foundry-undo.ts');
const { runModuleExport } = await import('../foundry-module-export.ts');
const { noteVersion, updateEntry } = await import('../foundry-update.ts');

const S = 'TestBook';
const WORLD = { key: 'greyhollow', name: 'Greyhollow' };
const list = (brew: Obj, prop: string) => brew[prop] as Obj[];

const of = { source: S, className: 'Chandler', classSource: S };
const flare = (name = 'Flare', dice = 1, range = '30'): Obj => ({
  type: 'save',
  name,
  damage: { parts: [{ number: dice, denomination: 6, types: ['fire'] }] },
  range: { value: range, units: 'ft' },
});
const feature = (name: string, level: number): Obj => ({
  ...of,
  name,
  subclassShortName: 'Fury',
  subclassSource: S,
  level,
});
const featureRef = (name: string, level: number) =>
  `${name}|Chandler|${S}|Fury|${S}|${level}`;

/** A subclass with three features, one with a button; a deck; a spell; a creature with gear from a compendium. */
const book = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
  spell: [
    {
      name: 'Spark',
      source: S,
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 30 } },
      components: { v: true },
      duration: [{ type: 'instant' }],
      entries: ['A creature takes {@damage 1d6} fire damage.'],
    },
  ],
  subclass: [
    {
      ...of,
      name: 'Guild of Fury',
      shortName: 'Fury',
      subclassFeatures: [
        featureRef('Hot Wax', 3),
        featureRef('Snuff', 7),
        featureRef('Gutter', 11),
      ],
    },
  ],
  subclassFeature: [
    { ...feature('Hot Wax', 3), entries: ['You drip.'] },
    { ...feature('Snuff', 7), entries: ['You go dark.'] },
    { ...feature('Gutter', 11), entries: ['You flicker.'] },
  ],
  foundrySubclassFeature: [{ ...feature('Hot Wax', 3), activities: [flare()] }],
  deck: [
    {
      name: 'Soot Deck',
      source: S,
      cards: [`Ash|Soot Deck|${S}`, `Coal|Soot Deck|${S}`],
      entries: ['Draw one.'],
    },
  ],
  card: [
    { name: 'Ash', source: S, set: 'Soot Deck', entries: ['You sneeze.'] },
    { name: 'Coal', source: S, set: 'Soot Deck', entries: ['You are warm.'] },
  ],
});

const wisp = (trait: string): Obj => ({
  name: 'Ember Wisp',
  source: S,
  size: ['T'],
  type: 'elemental',
  alignment: ['N'],
  ac: [12],
  hp: { average: 3, formula: '1d6' },
  speed: { walk: 30 },
  str: 10,
  dex: 10,
  con: 10,
  int: 10,
  wis: 10,
  cha: 10,
  passive: 10,
  cr: '0',
  trait: [{ name: 'Lit', entries: [trait] }],
});

let w: ReturnType<typeof readableWorld>;
/** Which world `w` is. */
let here = WORLD;
/** The file as it is now. */
let brew: Obj;
beforeEach(() => {
  resetDisk();
  here = WORLD;
  w = readableWorld(book());
  brew = w.file.brew;
});

const idOf = (name: string): string =>
  sendBook(brew, []).rows.find((r) => r.name === name)!.id;
const target = (name: string) => ({
  file: 'f',
  clientId: 'c',
  world: here,
  row: idOf(name),
});
/** Over whatever is there, as "Replace" does. */
const send = (...names: string[]) =>
  sendTicked(
    {
      file: 'f',
      clientId: 'c',
      clear: false,
      world: here,
      existing: 'replace',
      ticked: new Set(names.map(idOf)),
    },
    w.io,
  );
const FURY = 'Guild of Fury (Chandler)';
const line = (name = FURY) => disk.log.worlds[here.key]?.rows[idOf(name)];

const compare = (name = FURY) => compareEntry(target(name), w.io);
const said = (ds: Difference[]) =>
  ds.map((d) => [d.heading, d.what, d.under, d.pick]).sort();
/** Compare and update with the picks a list starts with, but for those given. */
async function update(
  name = FURY,
  picks: (d: Difference) => Pick | null = (d) => d.pick,
  c?: EntryComparison,
) {
  const from = c ?? (await compare(name));
  const got = await updateEntry(
    from,
    Object.fromEntries(
      from.differences.flatMap((d) => (picks(d) ? [[d.id, picks(d)!]] : [])),
    ),
    w.io,
  );
  if ('changed' in got) throw new Error('changed meanwhile');
  return got.outcome;
}
const stands = async (name = FURY) => {
  const row = sendBook(brew, []).rows.find((r) => r.name === name)!;
  return inWorld(
    row,
    versionHash(row, emptyOverlay()),
    line(name),
    await readPresent('c', disk.log.worlds[WORLD.key]),
  ).is;
};

const doc = (name: string): Obj => w.named(name)[0];
const system = (d: Obj) => d.system as Obj;
const buttons = (d: Obj) => Object.values(system(d).activities as Obj) as Obj[];
const button = (name = 'Flare', d = doc('Hot Wax')) =>
  buttons(d).find((a) => a.name === name)!;
const dice = (a: Obj) => ((a.damage as Obj).parts as Obj[])[0].number;
const range = (a: Obj) => (a.range as Obj).value;
const text = (d: Obj) => String((system(d).description as Obj).value);
const setText = (d: Obj, value: string) =>
  void ((system(d).description as Obj).value = value);
/** Every document, without version stamps. */
const contents = () =>
  Object.fromEntries([...w.docs].map(([k, d]) => [k, unstamped(d)]));
const kept = () =>
  structuredClone({
    copies: disk.copies,
    rows: disk.log.worlds[WORLD.key]?.rows,
    at: disk.log.worlds[WORLD.key]?.at,
  });

/** The file's button does `n` dice; Foundry's reaches `r` ft. */
const fileDice = (n: number) =>
  void (list(brew, 'foundrySubclassFeature')[0].activities = [
    flare('Flare', n),
  ]);
const gmRange = (r: string) =>
  w.edit('Hot Wax', (d) => void ((button('Flare', d).range as Obj).value = r));

describe('what differs', () => {
  it('is nothing right after a send, though Foundry fills in and tidies what it stores', async () => {
    list(brew, 'subclassFeature')[1].entries = [
      'You go&nbsp;dark.',
      { type: 'hr' },
    ];
    await send(FURY);
    const c = await compare();
    expect(said(c.differences)).toEqual([]);
    expect(c.noCopy).toBe(false);
    expect(Object.keys(c.docs)).toHaveLength(4);
    expect(w.log.filter((l) => l.action === 'write')).toHaveLength(1);
  });

  it('buildForWorld opens no compendium', async () => {
    const got = await buildForWorld(
      {
        file: 'f',
        clientId: 'c',
        packs: { class: 'world.class' },
        choose: (packs) =>
          new Set([
            `class|${String(packs.find((p) => p.key === 'class')!.documents[0].data._id)}`,
          ]),
      },
      w.io,
    );
    expect(got.packs.flatMap((p) => p.documents.map((d) => d.name))).toEqual([
      'Guild of Fury',
    ]);
    expect(JSON.stringify(got.packs)).toContain('Compendium.world.class.Item.');
    expect(w.log).toEqual([]);
  });

  it('is told in the form Foundry stores: a newer default is no change', async () => {
    await send(FURY);
    // As after a dnd5e upgrade: what's stored, and every form, has a field more.
    const { readPack } = w.io;
    const upgraded = (d: Obj | null) =>
      d && { ...d, system: { ...system(d), attunedTo: 'none' } };
    w.io.readPack = async (...ask) => {
      const got = await readPack!(...ask);
      return {
        ...got,
        stored: got.stored.map((d) => upgraded(d)!),
        forms: got.forms.map(upgraded),
      };
    };
    expect(said((await compare()).differences)).toEqual([]);
  });

  it("can't be told when the build isn't whole, or Foundry can't read the file's version", async () => {
    await send(FURY);
    w.io.prices = async () => {
      throw new Error('no');
    };
    await expect(compare()).rejects.toThrow(
      "This entry can't be compared now. Lists > Prices couldn't be read",
    );
    delete w.io.prices;
    const { readPack } = w.io;
    w.io.readPack = async (...ask) => ({
      ...(await readPack!(...ask)),
      forms: (ask[3] ?? []).map(() => null),
    });
    await expect(compare()).rejects.toThrow(
      "Foundry can't read this file's version of",
    );
  });

  it("an entry last sent to a module isn't compared with the world's own compendia", async () => {
    await send(FURY);
    line()!.docs = line()!.docs.map((d) =>
      d.replace('Compendium.world.', 'Compendium.test-book.'),
    );
    await expect(compare()).rejects.toThrow('last sent to a module');
  });
});

describe('an update', () => {
  it("sends the file's change and keeps the edit made in Foundry", async () => {
    await send(FURY, 'Spark');
    fileDice(3);
    gmRange('60');
    w.edit('Hot Wax', (d) =>
      Object.assign(d, {
        folder: 'aFolderOfTheirs1',
        sort: 7,
        ownership: { default: 2 },
        flags: { ...(d.flags as Obj), theirs: { note: 'hi' } },
      }),
    );
    const before = contents();
    const c = await compare();
    expect(said(c.differences)).toEqual([
      ['Hot Wax', 'Damage', 'file', 'file'],
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    w.folders.set('world.class/aFolderOfTheirs1', {});
    w.log.length = 0;
    await update();
    expect([dice(button()), range(button())]).toEqual([3, '60']);
    // Nothing else, in it or in another document.
    const key = `world.class/${String(doc('Hot Wax')._id)}`;
    const after = contents();
    (
      (button('Flare', after[key] as Obj).damage as Obj).parts as Obj[]
    )[0].number = 1;
    expect(after).toEqual(before);
    expect(w.log).toEqual([
      {
        action: 'write',
        pack: 'world.class',
        documents: ['Hot Wax'],
        remove: [],
      },
    ]);
  });

  it('after it the entry is up to date, and an edit that was kept stays listed as an edit', async () => {
    await send(FURY);
    fileDice(3);
    gmRange('60');
    await update();
    expect(await stands()).toBe('sent');
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    // The next one still doesn't take it for a change in the file.
    fileDice(4);
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Damage', 'file', 'file'],
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    await update();
    expect([dice(button()), range(button())]).toEqual([4, '60']);
  });

  it('two in a row, with an activity put ahead of another in between: each keeps its id and its edits', async () => {
    const activities = (...all: Obj[]) =>
      void (list(brew, 'foundrySubclassFeature')[0].activities = all);
    activities(flare('Flare'), flare('Drip'));
    await send(FURY);
    const ids = () =>
      Object.fromEntries(buttons(doc('Hot Wax')).map((a) => [a.name, a._id]));
    const { Flare, Drip } = ids();
    gmRange('60');
    // A build's ids follow position, so this one gets Flare's.
    activities(flare('Melt'), flare('Flare', 2), flare('Drip'));
    await update();
    expect(ids()).toMatchObject({ Flare, Drip });
    expect([dice(button()), range(button())]).toEqual([2, '60']);
    const { Melt } = ids();
    w.edit(
      'Hot Wax',
      (d) => void ((button('Melt', d).range as Obj).value = '90'),
    );
    activities(
      flare('Singe'),
      flare('Melt', 5),
      flare('Flare', 3),
      flare('Drip'),
    );
    const c = await compare();
    expect(said(c.differences)).toEqual([
      ['Hot Wax › Flare', 'Damage', 'file', 'file'],
      ['Hot Wax › Flare', 'Range', 'foundry', 'foundry'],
      ['Hot Wax › Melt', 'Damage', 'file', 'file'],
      ['Hot Wax › Melt', 'Range', 'foundry', 'foundry'],
      ['Hot Wax › Singe', 'New', 'file', 'file'],
    ]);
    await update();
    expect(ids()).toMatchObject({ Flare, Drip, Melt });
    expect(
      ['Flare', 'Melt', 'Singe', 'Drip'].map((n) => [
        dice(button(n)),
        range(button(n)),
      ]),
    ).toEqual([
      [3, '60'],
      [5, '90'],
      [1, '30'],
      [1, '30'],
    ]);
    expect(said((await compare()).differences).map((d) => d[2])).toEqual([
      'foundry',
      'foundry',
    ]);
  });

  it('an edit in Foundry after the list was made comes back as a new list, and nothing is written', async () => {
    await send(FURY);
    fileDice(3);
    const c = await compare();
    gmRange('60');
    const before = [contents(), kept()];
    w.log.length = 0;
    const got = await updateEntry(c, {}, w.io);
    expect('changed' in got && said(got.changed.differences)).toEqual([
      ['Hot Wax', 'Damage', 'file', 'file'],
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    expect([contents(), kept()]).toEqual(before);
    expect(w.log).toEqual([]);
    expect(await undoOf(target(FURY))).toBeNull();
  });

  it('so does one that leaves nothing to write', async () => {
    await send(FURY);
    fileDice(3);
    const c = await compare();
    w.edit(
      'Hot Wax',
      (d) =>
        void (((button('Flare', d).damage as Obj).parts as Obj[])[0].number =
          3),
    );
    const got = await updateEntry(c, {}, w.io);
    expect('changed' in got && got.changed.differences).toEqual([]);
  });

  it('so does a change in the file: only what was shown is written', async () => {
    await send(FURY);
    fileDice(3);
    const c = await compare();
    fileDice(9);
    const got = await updateEntry(c, {}, w.io);
    expect('changed' in got && got.changed.differences[0].file).toContain(
      '9d6',
    );
    expect(dice(button())).toBe(1);
  });

  it('a document edited while it runs is left as it is, and named; the others are written', async () => {
    await send(FURY);
    fileDice(3);
    list(brew, 'subclassFeature')[1].entries = ['You go very dark.'];
    const c = await compare();
    let reads = 0;
    // The first read is the check, the second comes right before the write.
    w.hooks.before = (action) => {
      if (action === 'read' && ++reads === 2) gmRange('60');
    };
    const out = await update(FURY, undefined, c);
    w.hooks.before = () => undefined;
    expect(out.packs[0].failed).toEqual([
      {
        id: doc('Hot Wax')._id,
        name: 'Hot Wax',
        error:
          'It was edited in Foundry while this ran, so it was left as it is.',
      },
    ]);
    expect([dice(button()), range(button())]).toEqual([1, '60']);
    expect(text(doc('Snuff'))).toContain('very dark');
    // It's asked again, and Undo doesn't take the edit away.
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Damage', 'file', 'file'],
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(range(button())).toBe('60');
    expect(text(doc('Snuff'))).not.toContain('very dark');
  });

  it('needs a pick for each difference without a copy', async () => {
    await send(FURY);
    disk.copies = {};
    fileDice(3);
    gmRange('60');
    const c = await compare();
    expect(c.noCopy).toBe(true);
    expect(said(c.differences)).toEqual([
      ['Hot Wax', 'Damage', 'unknown', null],
      ['Hot Wax', 'Range', 'unknown', null],
    ]);
    await expect(
      updateEntry(
        c,
        { [c.differences.find((d) => d.what === 'Damage')!.id]: 'file' },
        w.io,
      ),
    ).rejects.toThrow('Pick a version first: Hot Wax, Range.');
    expect(dice(button())).toBe(1);
    await update(FURY, (d) => (d.what === 'Damage' ? 'file' : 'foundry'), c);
    expect([dice(button()), range(button())]).toEqual([3, '60']);
    const next = await compare();
    expect(next.noCopy).toBe(false);
    expect(said(next.differences)).toEqual([
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
  });

  it('copies older than their line count as none: the send stopped before it kept them', async () => {
    await send(FURY);
    fileDice(3);
    line()!.at = '2999-01-01T00:00:00.000Z';
    expect((await compare()).noCopy).toBe(true);
  });

  it('opens no compendium the world has, and leaves its folders alone', async () => {
    await send(FURY);
    const [id] = [...w.folders].find(([, f]) => f.name === 'Guild of Fury')!;
    w.folders.set(id, { ...w.folders.get(id), name: 'Renamed by the GM' });
    list(brew, 'subclassFeature').push({
      ...feature('Taper', 15),
      entries: ['You taper.'],
    });
    (list(brew, 'subclass')[0].subclassFeatures as string[]).push(
      featureRef('Taper', 15),
    );
    w.log.length = 0;
    expect(said((await compare()).differences)).toContainEqual([
      'Taper',
      'New feature',
      'file',
      'file',
    ]);
    await update();
    expect(doc('Taper').folder).toBe(doc('Hot Wax').folder);
    expect(w.folders.get(id)!.name).toBe('Renamed by the GM');
    expect(w.log.map((l) => l.action)).toEqual(['write']);
    expect(await stands()).toBe('sent');
    expect(line()!.docs).toHaveLength(5);
  });

  it('a creature keeps the gear it was sent with, and what changed in the gear since is listed', async () => {
    const lantern = (weight: number): Obj => ({
      _id: 'gearItem00000001',
      name: 'Lantern',
      type: 'loot',
      system: { quantity: 1, weight: { value: weight } },
      effects: [],
      flags: {},
    });
    const uuid = 'Compendium.reef.gear.Item.gearItem00000001';
    w.gear.set(uuid, lantern(2));
    brew.monster = [wisp('It glows.')];
    // The build's own link to its gear, as the exporter writes one the world has.
    const { writePack, readPack } = w.io;
    const linked = (d: Obj): Obj =>
      d.type === 'npc' && !(d.items as Obj[]).some((i) => i.name === 'Lantern')
        ? {
            ...d,
            items: [
              ...(d.items as Obj[]),
              {
                _id: 'lanternOfWisp001',
                name: 'Lantern',
                type: 'loot',
                system: {},
                flags: {
                  'foundry-homebrew-bridge': { compendiumSource: uuid },
                },
              },
            ],
          }
        : d;
    w.io.writePack = (c, pack, documents, ...rest) =>
      writePack(c, pack, documents.map(linked), ...rest);
    w.io.readPack = (c, pack, ids, documents = []) =>
      readPack!(c, pack, ids, documents.map(linked));
    await send('Ember Wisp');
    expect(said((await compare('Ember Wisp')).differences)).toEqual([]);
    w.gear.set(uuid, lantern(5));
    const c = await compare('Ember Wisp');
    expect(said(c.differences)).toEqual([
      ['Ember Wisp › Lantern', 'Weight', 'file', 'file'],
    ]);
    await update('Ember Wisp');
    expect(
      (
        (doc('Ember Wisp').items as Obj[]).find((i) => i.name === 'Lantern')!
          .system as Obj
      ).weight,
    ).toEqual({ value: 5 });
    expect(said((await compare('Ember Wisp')).differences)).toEqual([]);
  });
});

describe('an edit saved in the app', () => {
  const ELSEWHERE = { key: 'other', name: 'Other' };
  /** Save what `compare` lists or found added, by what it's called. */
  async function save(what: string, name = FURY): Promise<SavedEdit> {
    const c = await compare(name);
    const of = [...c.differences, ...c.added] as (Difference | Added)[];
    const d = of.find((x) => ('what' in x ? x.what : 'Added') === what)!;
    const got = editFrom(c, d);
    if ('no' in got) throw new Error(got.no);
    await fakeApi.changeSavedEdits('f', { add: [got] });
    return got;
  }
  /** Nothing is listed, before the next update and after it, and that writes nothing. */
  async function listsNothing(name = FURY) {
    for (const when of ['before', 'after']) {
      const c = await compare(name);
      expect([when, said(c.differences), c.added, c.aside]).toEqual([when, [], [], []]);
      const was = contents();
      await update(name);
      expect(contents()).toEqual(was);
    }
    const row = sendBook(brew, []).rows.find((r) => r.name === name)!;
    expect(line(name)!.hash).toBe(versionHash(row, emptyOverlay(), disk.edits));
  }

  it('is in the next build, and in another world', async () => {
    await send(FURY);
    disk.log.worlds[ELSEWHERE.key] = structuredClone(disk.log.worlds[WORLD.key]);
    gmRange('60');
    await save('Range');
    await listsNothing();

    // The other world has it as it was sent.
    const other = readableWorld(book());
    const row = sendBook(brew, []).rows.find((r) => r.name === FURY)!;
    const now = () => inWorld(row, versionHash(row, emptyOverlay(), disk.edits), disk.log.worlds[ELSEWHERE.key].rows[row.id], null).is;
    expect(now()).toBe('changed');
    await sendTicked({ file: 'f', clientId: 'c', clear: false, world: ELSEWHERE, ticked: new Set([row.id]) }, other.io);
    expect(now()).toBe('sent');
    expect(range(button('Flare', other.named('Hot Wax')[0]))).toBe('60');
  });

  // Until an override is set, a spell's button goes by the spell, and its own time isn't listed.
  it("has all of a spell button's own casting time, also what an update before it didn't list", async () => {
    await send('Spark');
    (list(brew, 'spell')[0].time as Obj[])[0].unit = 'bonus';
    const c = await compare('Spark');
    expect(said(c.differences)).toEqual([['Spark', 'Activation', 'file', 'file']]);
    await update('Spark', undefined, c);
    expect(said((await compare('Spark')).differences)).toEqual([]);
    const own = (d = doc('Spark')) => buttons(d)[0].activation as Obj;
    expect([(system(doc('Spark')).activation as Obj).type, own().type]).toEqual(['bonus', 'action']);

    w.edit('Spark', (d) => void (own(d).override = true));
    const [d, ...others] = (await compare('Spark')).differences;
    expect(others).toEqual([]);
    expect(d).toMatchObject({ what: 'Activation', under: 'both', pick: 'foundry' });
    expect(d.paths.sort()).toEqual(['activation.override', 'activation.type']);
    await save('Activation', 'Spark');
    await listsNothing('Spark');
    await send('Spark');
    expect(own()).toMatchObject({ type: 'action', override: true });
  });

  it("stops when the file's value moves, and is listed under both", async () => {
    await send(FURY);
    gmRange('60');
    const edit = await save('Range');
    await update();
    const reach = (r: string) => void (list(brew, 'foundrySubclassFeature')[0].activities = [flare('Flare', 1, r)]);
    reach('45');
    const c = await compare();
    expect(said(c.differences)).toEqual([['Hot Wax', 'Range', 'both', 'foundry']]);
    expect(c.differences[0]).toMatchObject({ foundry: '60 feet away', file: '45 feet away' });
    expect(c.aside).toEqual([edit]);
    // Left as Foundry's, it stays there; and an update asks again.
    await update();
    expect(range(button())).toBe('60');
    // Saved again it stands on the file's new value.
    await save('Range');
    expect(disk.edits).toHaveLength(1);
    await listsNothing();
    expect(range(button())).toBe('60');
  });

  it("one set aside in a world that never got it is only the file's change there", async () => {
    await send(FURY);
    gmRange('60');
    await save('Range');
    gmRange('30');
    list(brew, 'foundrySubclassFeature')[0].activities = [flare('Flare', 1, '45')];
    expect(said((await compare()).differences)).toEqual([['Hot Wax', 'Range', 'file', 'file']]);
  });

  it('follows an activity whose id changed after preparing again', async () => {
    await send(FURY);
    gmRange('60');
    await save('Range');
    list(brew, 'foundrySubclassFeature')[0].activities = [flare('Spit', 2, '10'), flare()];
    const c = await compare();
    expect(c.aside).toEqual([]);
    expect(said(c.differences)).toEqual([['Hot Wax › Spit', 'New', 'file', 'file']]);
    await update();
    expect(buttons(doc('Hot Wax')).map((a) => [a.name, range(a)]).sort()).toEqual([['Flare', '60'], ['Spit', '10']]);
    await listsNothing();
  });

  const BLAST = 'gmBlast000000000';
  const addBlast = () =>
    w.edit('Hot Wax', (d) => void ((system(d).activities as Obj)[BLAST] = { ...structuredClone(button('Flare', d)), _id: BLAST, name: 'Blast' }));

  it('can be an activity added in Foundry, which is told apart from the differences until then', async () => {
    await send(FURY);
    addBlast();
    const c = await compare();
    expect(c.differences).toEqual([]);
    expect(c.added).toMatchObject([{ heading: 'Hot Wax › Blast', part: [{ kind: 'activities', id: BLAST }] }]);
    expect(c.added[0].foundry).toContain('30 feet');
    await save('Added');
    await listsNothing();
    // Another change of the file leaves it, and its id.
    fileDice(3);
    await update();
    expect((system(doc('Hot Wax')).activities as Obj)[BLAST]).toMatchObject({ name: 'Blast' });
    expect(buttons(doc('Hot Wax'))).toHaveLength(2);
    await listsNothing();
  });

  it('of a part that was saved and changed in Foundry before the next update is still that part', async () => {
    await send(FURY);
    addBlast();
    await save('Added');
    w.edit(
      'Hot Wax',
      (d) => void ((button('Blast', d).range as Obj).value = '90'),
    );
    const c = await compare();
    expect(c.added).toEqual([]);
    expect(said(c.differences)).toEqual([
      ['Hot Wax › Blast', 'Range', 'both', 'foundry'],
    ]);
    await save('Range');
    expect(disk.edits).toHaveLength(1);
    await listsNothing();
  });

  it('of a part that a saved edit put there is one edit with it, and gone with it', async () => {
    await send(FURY);
    addBlast();
    await save('Added');
    await update();
    w.edit('Hot Wax', (d) => void ((button('Blast', d).range as Obj).value = '90'));
    expect(said((await compare()).differences)).toEqual([['Hot Wax › Blast', 'Range', 'foundry', 'foundry']]);
    await save('Range');
    expect(disk.edits).toHaveLength(1);
    await listsNothing();
    w.edit('Hot Wax', (d) => void delete (system(d).activities as Obj)[BLAST]);
    await save('Removed in Foundry');
    expect(disk.edits).toEqual([]);
    await listsNothing();
  });

  it('of a part that a saved edit put there keeps every change saved with it', async () => {
    await send(FURY);
    addBlast();
    await save('Added');
    await update();
    w.edit('Hot Wax', (d) => {
      const blast = button('Blast', d);
      (blast.range as Obj).value = '90';
      ((blast.damage as Obj).parts as Obj[])[0].number = 4;
    });
    const c = await compare();
    expect(c.differences.map((d) => d.what).sort()).toEqual(['Damage', 'Range']);
    await fakeApi.changeSavedEdits('f', { add: editsFrom(c, c.differences) });
    expect(disk.edits).toHaveLength(1);
    await listsNothing();
  });

  it('can be a part removed in Foundry, and put back there', async () => {
    await send(FURY);
    const flares = structuredClone(system(doc('Hot Wax')).activities as Obj);
    w.edit('Hot Wax', (d) => void (system(d).activities = {}));
    await save('Removed in Foundry');
    await listsNothing();
    w.edit('Hot Wax', (d) => void (system(d).activities = flares));
    await save('Added');
    expect(disk.edits).toEqual([]);
    await listsNothing();
  });

  it("taken out of the list again is the file's change", async () => {
    await send(FURY);
    gmRange('60');
    const edit = await save('Range');
    await update();
    await fakeApi.changeSavedEdits('f', { remove: [edit.id] });
    expect(said((await compare()).differences)).toEqual([['Hot Wax', 'Range', 'file', 'file']]);
  });

  it("can't be long text, or what only this world has", async () => {
    await send(FURY);
    w.edit('Hot Wax', (d) => {
      setText(d, '<p>Theirs.</p>');
      button('Flare', d).effects = [{ _id: 'x', uuid: 'Actor.aaaaaaaaaaaaaaaa.ActiveEffect.bbbbbbbbbbbbbbbb' }];
    });
    const c = await compare();
    expect(Object.fromEntries(c.differences.map((d) => [d.what, editFrom(c, d)]))).toEqual({
      Description: { no: "Description text can't be saved in the app." },
      'Effects applied': { no: 'It points at something only this world has.' },
    });
    w.remove('Snuff');
    const gone = await compare();
    expect(editFrom(gone, gone.differences.find((d) => d.what === 'Removed in Foundry')!)).toEqual({ no: "A removed document can't be saved in the app." });
  });

  it('is left alone by Undo of an update that did not save it', async () => {
    await send(FURY);
    gmRange('60');
    const edit = await save('Range');
    fileDice(3);
    await update();
    await undoUpdate(target(FURY), {}, w.io);
    expect(disk.edits).toEqual([edit]);
    expect(said((await compare()).differences)).toEqual([['Hot Wax', 'Damage', 'file', 'file']]);
  });

  it('is in a module export and in a saved Foundry version', async () => {
    await send(FURY);
    gmRange('60');
    await save('Range');
    const module = world(brew, 'test-book');
    await runModuleExport({ file: 'f', clientId: 'c', clear: false, origin: 'o', packs: { class: 'Classes' } }, module.io, moduleIo(module.io));
    expect(range(button('Flare', module.named('Hot Wax')[0]))).toBe('60');
    const files = snapshotFiles(brew, null, { at: '', exporter: '', edits: disk.edits });
    const { documents } = JSON.parse(files.find((f) => f.name === 'class.json')!.text) as { documents: Obj[] };
    expect(range(button('Flare', documents.find((d) => d.name === 'Hot Wax')))).toBe('60');
    const { notes } = JSON.parse(files.at(-1)!.text) as { notes: string[] };
    expect(notes.join()).not.toContain('saved from Foundry');
  });

  it("nothing is written while they can't be read: not by a send, an update or a module export", async () => {
    await send(FURY);
    const c = await compare();
    const was = [contents(), kept()];
    w.log.length = 0;
    disk.noEdits = true;
    const module = moduleIo(w.io);
    const tries = [
      () => send(FURY),
      () => updateEntry(c, {}, w.io),
      () => compare(),
      () => runModuleExport({ file: 'f', clientId: 'c', clear: false, origin: 'o', packs: { class: 'Classes' } }, w.io, module),
    ];
    for (const run of tries) await expect(run()).rejects.toThrow('foundry-edits.json');
    expect([contents(), kept()]).toEqual(was);
    expect(w.log).toEqual([]);
    expect(module.written).toEqual([]);
  });
});

describe('edits saved from one of two worlds', () => {
  type World = typeof w;
  const first = WORLD;
  const second = { key: 'saltmere', name: 'Saltmere' };
  let worlds: Map<string, World>;
  const go = (to: typeof WORLD): void => {
    here = to;
    w = worlds.get(to.key)!;
    w.open();
  };
  beforeEach(() => {
    const mine = w;
    worlds = new Map([
      [first.key, mine],
      [second.key, readableWorld(brew)],
    ]);
    go(first);
  });

  const file = (...all: Obj[]) =>
    void (list(brew, 'foundrySubclassFeature')[0].activities = all);
  /** What the open world has: name, dice, range. */
  const has = () =>
    buttons(doc('Hot Wax'))
      .map((a) => [a.name ?? '', dice(a), range(a)])
      .sort();
  /** The same of the next build. */
  const built = () => {
    const { packs } = sendBook(brew, [], true, disk.edits).translated(
      emptyOverlay(),
    );
    const of = packs.flatMap((p) => p.documents).find((d) => d.name === 'Hot Wax');
    return buttons(of!.data)
      .map((a) => [a.name ?? '', dice(a), range(a)])
      .sort();
  };
  const gm = (change: (all: Obj[]) => void) =>
    w.edit('Hot Wax', (d) => change(buttons(d)));
  const setRange = (name: string, feet: string) =>
    gm((all) => void ((all.find((a) => a.name === name)!.range as Obj).value = feet));
  const setDice = (name: string, n: number) =>
    gm((all) => void ((((all.find((a) => a.name === name)!.damage as Obj).parts as Obj[])[0]).number = n));
  async function save(what: string, heading = ''): Promise<SavedEdit> {
    const c = await compare();
    const d = [...c.differences, ...c.added].find(
      (x) =>
        ('what' in x ? x.what : 'Added') === what && x.heading.endsWith(heading),
    )!;
    const got = editFrom(c, d);
    if ('no' in got) throw new Error(got.no);
    await fakeApi.changeSavedEdits('f', { add: [got] });
    return got;
  }
  const listed = async () => said((await compare()).differences);

  const GONE = 'Not in this file any more';
  /** The file dropped Snuff, which was the second; Foundry's is kept. A new Flare is the second now. */
  async function keepSnuff() {
    file(flare('Burn'));
    await save(GONE, 'Snuff');
    file(flare('Burn'), flare('Flare', 2, '40'));
  }

  it("a kept activity saved again doesn't take the place of the one that has its id in the file now", async () => {
    file(flare('Burn'), flare('Snuff'));
    await send(FURY);
    await keepSnuff();
    await update();
    setRange('Snuff', '90');
    await save('Range', 'Snuff');
    expect(built()).toEqual([
      ['Burn', 1, '30'],
      ['Flare', 2, '40'],
      ['Snuff', 1, '90'],
    ]);
    expect(disk.edits.map((e) => e.what)).toEqual(['Kept from Foundry']);
    expect(await listed()).toEqual([]);
    // That one can be saved too.
    setDice('Flare', 5);
    await save('Damage', 'Flare');
    expect(built()[1]).toEqual(['Flare', 5, '40']);
    expect(await listed()).toEqual([]);
    await update();
    expect(has()).toEqual(built());
  });

  it("a kept activity is a new one in a world where its id is another's", async () => {
    file(flare('Burn'), flare('Snuff'));
    await send(FURY);
    file(flare('Burn'), flare('Flare', 2, '40'));
    go(second);
    await send(FURY);
    setDice('Flare', 5);
    go(first);
    await keepSnuff();
    go(second);
    expect(await listed()).toEqual([
      ['Hot Wax › Flare', 'Damage', 'foundry', 'foundry'],
      ['Hot Wax › Snuff', 'New', 'file', 'file'],
    ]);
    await update();
    expect(has()).toEqual([
      ['Burn', 1, '30'],
      ['Flare', 5, '40'],
      ['Snuff', 1, '30'],
    ]);
  });

  it('edits of two activities that had the same id stand beside each other, and the later of one activity wins', async () => {
    file(flare('Burn'));
    await send(FURY);
    file(flare('Flare'), flare('Burn'));
    go(second);
    await send(FURY);
    go(first);
    setRange('Burn', '60');
    const burn = await save('Range');
    go(second);
    setRange('Flare', '90');
    const edit = await save('Range', 'Flare');
    expect(built()).toEqual([
      ['Burn', 1, '60'],
      ['Flare', 1, '90'],
    ]);
    expect(edit.id).not.toBe(burn.id);
    setRange('Burn', '120');
    await save('Range', 'Burn');
    expect(disk.edits).toHaveLength(2);
    expect(built()[0]).toEqual(['Burn', 1, '120']);
    expect(await listed()).toEqual([]);
    // The first still knows which of its activities it is.
    go(first);
    expect(await listed()).toEqual([
      ['Hot Wax › Burn', 'Range', 'both', 'foundry'],
      ['Hot Wax › Flare', 'New', 'file', 'file'],
    ]);
  });

  it("activities without a name aren't taken for each other where they were sent in another order", async () => {
    const [near, far] = [flare('', 1, '10'), flare('', 2, '20')];
    for (const a of [near, far]) delete a.name;
    file(near, far);
    await send(FURY);
    file(far, near);
    go(second);
    await send(FURY);
    go(first);
    gm((all) => {
      for (const a of all) (a.range as Obj).value = `1${range(a)}`;
    });
    await save('Range');
    await save('Range');
    const now = [
      ['', 1, '110'],
      ['', 2, '120'],
    ];
    expect(built()).toEqual(now);
    expect(await listed()).toEqual([]);
    go(second);
    const was = Object.fromEntries(buttons(doc('Hot Wax')).map((a) => [String(a._id), dice(a)]));
    expect((await listed()).map(([, ...rest]) => rest)).toEqual([
      ['Range', 'file', 'file'],
      ['Range', 'file', 'file'],
    ]);
    await update();
    expect(has()).toEqual(now);
    expect(Object.fromEntries(buttons(doc('Hot Wax')).map((a) => [String(a._id), dice(a)]))).toEqual(was);
  });

  it('a whole send gives the parts other ids, and the edits know that', async () => {
    file(flare('Burn'));
    await send(FURY);
    setRange('Burn', '60');
    await save('Range');
    const [near, far] = [flare('Burn', 1), flare('Burn', 3, '20')];
    file(far, near);
    await send(FURY);
    expect(await listed()).toEqual([]);
    expect(has()).toEqual([
      ['Burn', 1, '60'],
      ['Burn', 3, '20'],
    ]);
  });

  it('an edit is of the same activity when an update took it out and a later one put it back', async () => {
    file(flare('Burn'), flare('Snuff'));
    await send(FURY);
    setRange('Snuff', '60');
    await save('Range');
    file(flare('Burn'));
    await update(FURY, () => 'file');
    expect(has()).toHaveLength(1);
    file(flare('Burn'), flare('Snuff'));
    await update();
    expect(has()[1]).toEqual(['Snuff', 1, '60']);
    expect(await listed()).toEqual([]);
  });

  /** One that only its place, type and values tell from others. */
  const unnamed = (n: number, feet: string): Obj => {
    const { name: _, ...rest } = flare('', n, feet);
    return rest;
  };

  it('a kept activity without a name is the one that was sent to another world', async () => {
    file(unnamed(1, '10'), unnamed(2, '20'));
    await send(FURY);
    go(second);
    await send(FURY);
    go(first);
    gm(([a]) => void ((a.range as Obj).value = '110'));
    file(unnamed(2, '20'));
    await save(GONE);
    go(second);
    expect((await listed()).map(([, ...rest]) => rest)).toEqual([
      ['Range', 'file', 'file'],
    ]);
  });

  it('an activity that was added, kept and changed is the same one in another world', async () => {
    file(flare('Burn'));
    await send(FURY);
    go(second);
    await send(FURY);
    go(first);
    w.edit('Hot Wax', (d) => {
      const id = 'gmGlare000000000';
      (system(d).activities as Obj)[id] = { ...flare('Glare'), _id: id };
    });
    await save('Added', 'Glare');
    go(second);
    await update();
    go(first);
    setRange('Glare', '90');
    await save('Range', 'Glare');
    go(second);
    expect(await listed()).toEqual([
      ['Hot Wax › Glare', 'Range', 'file', 'file'],
    ]);
  });

  it("an activity that an edit from another world removed doesn't keep the file's changes from the other", async () => {
    file(unnamed(1, '10'), unnamed(2, '20'));
    await send(FURY);
    go(second);
    await send(FURY);
    go(first);
    w.edit('Hot Wax', (d) => {
      const all = system(d).activities as Obj;
      delete all[String(buttons(d)[0]._id)];
    });
    await save('Removed in Foundry');
    file(unnamed(1, '10'), unnamed(3, '20'));
    go(second);
    expect((await listed()).map(([, ...rest]) => rest).sort()).toEqual([
      ['Damage', 'file', 'file'],
      [GONE, 'file', 'file'],
    ]);
  });

  const removeAll = () =>
    w.edit('Hot Wax', (d) => void (system(d).activities = {}));
  const remove = (name: string) =>
    w.edit('Hot Wax', (d) => {
      const all = system(d).activities as Obj;
      delete all[String(button(name, d)._id)];
    });

  it("an id that an edit knows a part by isn't given to another one, once that part is gone", async () => {
    file(flare('Snuff'));
    await send(FURY);
    remove('Snuff');
    await save('Removed in Foundry');
    file(flare('Flare'), flare('Snuff'));
    await update();
    file(flare('Burn'), flare('Flare'), flare('Snuff'));
    await update();
    expect(has().map(([name]) => name)).toEqual(['Burn', 'Flare']);
    expect(await listed()).toEqual([]);
  });

  it("a new activity isn't written over one that an edit from another world removed", async () => {
    go(second);
    file(unnamed(1, '10'));
    await send(FURY);
    gm(([a]) => void ((a.range as Obj).value = '90'));
    go(first);
    file(unnamed(2, '10'));
    await send(FURY);
    removeAll();
    await save('Removed in Foundry');
    file(unnamed(2, '10'), unnamed(5, '50'));
    expect(built()).toEqual([['', 5, '50']]);
    go(second);
    await update();
    expect(has()).toEqual([
      ['', 1, '90'],
      ['', 5, '50'],
    ]);
  });

  it("a part one world's edit removed and another's kept is there again", async () => {
    file(flare('Burn'), flare('Snuff'));
    await send(FURY);
    go(second);
    await send(FURY);
    go(first);
    remove('Snuff');
    await save('Removed in Foundry');
    go(second);
    await save(GONE, 'Snuff');
    expect(disk.edits).toEqual([]);
    expect(await listed()).toEqual([]);
  });

  const UNUSED = 'The file has changed since these were saved from Foundry, so they weren\'t used: Hot Wax (Range).';
  it('a send, an update and a module export say which edits were set aside, when those documents go', async () => {
    await send(FURY, 'Spark');
    setRange('Flare', '60');
    await save('Range');
    expect((await send(FURY)).warnings).toEqual([]);
    file(flare('Flare', 1, '45'));
    expect((await update()).warnings).toEqual([UNUSED]);
    expect((await send('Spark')).warnings).toEqual([]);
    expect((await send(FURY)).warnings).toEqual([UNUSED]);
    const module = world(brew, 'test-book');
    const out = await runModuleExport({ file: 'f', clientId: 'c', clear: false, origin: 'o', packs: { class: 'Classes' } }, module.io, moduleIo(module.io));
    expect(out.warnings).toEqual([UNUSED]);
  });
});

/** Where a module goes; `written`: the module.json files. */
function moduleIo(io: ExportIo) {
  const written: unknown[] = [];
  return {
    written,
    lookup: async () => ({ own: null, taken: false }),
    write: async (_o: string, m: { id: string }) => {
      written.push(m);
      return { target: m.id, file: 'module.json', changed: true };
    },
    openPack: (c: string, pack: string, kind: 'Item', clear: boolean) =>
      io.openPack(c, pack, kind, clear, undefined, { key: 'class' } as never),
  } as unknown as ModuleIo & { written: unknown[] };
}

describe('whole documents', () => {
  const dropFeature = () => {
    list(brew, 'subclassFeature').splice(1, 1);
    (list(brew, 'subclass')[0].subclassFeatures as string[]).splice(1, 1);
  };

  it('a feature deleted in Foundry stays deleted, and the entry doesn\'t read "removed"', async () => {
    await send(FURY);
    w.remove('Snuff');
    fileDice(2);
    expect(await stands()).toBe('removed');
    expect(said((await compare()).differences)).toContainEqual([
      'Snuff',
      'Removed in Foundry',
      'foundry',
      'foundry',
    ]);
    await update();
    expect(w.named('Snuff')).toEqual([]);
    expect(await stands()).toBe('sent');
    // Also the next time, and when its text changes.
    expect(said((await compare()).differences)).toEqual([
      ['Snuff', 'Removed in Foundry', 'foundry', 'foundry'],
    ]);
    list(brew, 'subclassFeature')[1].entries = ['You go very dark.'];
    expect(said((await compare()).differences)).toEqual([
      ['Snuff', 'Removed in Foundry', 'both', 'foundry'],
    ]);
    await update();
    expect(w.named('Snuff')).toEqual([]);
    expect(said((await compare()).differences)).toEqual([
      ['Snuff', 'Removed in Foundry', 'foundry', 'foundry'],
    ]);
    await update(FURY, () => 'file');
    expect(text(doc('Snuff'))).toContain('very dark');
    expect(await stands()).toBe('sent');
    expect(said((await compare()).differences)).toEqual([]);
  });

  it("one deleted in Foundry isn't new when no copy was kept", async () => {
    await send(FURY);
    disk.copies = {};
    w.remove('Snuff');
    expect(said((await compare()).differences)).toEqual([
      ['Snuff', 'Removed in Foundry', 'foundry', 'foundry'],
    ]);
  });

  it.each([
    [
      'every document',
      () => [...w.docs.keys()].forEach((k) => w.docs.delete(k)),
    ],
    ['the whole compendium', () => w.drop('world.class')],
  ])(
    'an entry with %s deleted has none in Foundry, and a send puts it back',
    async (_what, wipe) => {
      await send(FURY);
      const before = contents();
      wipe();
      const c = await compare();
      expect(Object.keys(c.docs)).toHaveLength(4);
      expect(Object.values(c.docs).filter((d) => d.foundry)).toEqual([]);
      expect([c.lost, c.unsure]).toEqual([[], []]);
      await send(FURY);
      expect(contents()).toEqual(before);
      expect(said((await compare()).differences)).toEqual([]);
      expect(await stands()).toBe('sent');
    },
  );

  it('one that left the file stays unless picked, and is listed no more after an update', async () => {
    await send(FURY);
    dropFeature();
    const c = await compare();
    expect(said(c.differences)).toContainEqual([
      'Snuff',
      'Not in this file any more',
      'file',
      'foundry',
    ]);
    await update(FURY, undefined, c);
    expect(w.named('Snuff')).toHaveLength(1);
    expect(said((await compare()).differences)).toEqual([]);
    expect(line()!.docs).toHaveLength(3);
    // Its copy stays with it, and tells whether it's edited.
    expect(
      Object.values(disk.copies[`${WORLD.key} world.class`]).map(
        (k) => k.sent.name,
      ),
    ).toContain('Snuff');
  });

  it('one picked for removal goes; one Foundry keeps is named, and asked again', async () => {
    await send(FURY);
    dropFeature();
    w.undeletable.add('Snuff');
    const out = await update(FURY, () => 'file');
    expect(out.packs[0].notRemoved).toEqual([
      { name: 'Snuff', error: 'It is locked.' },
    ]);
    expect(out.packs[0].failed).toEqual([]);
    const again = await compare();
    expect(said(again.differences)).toEqual([
      ['Snuff', 'Not in this file any more', 'file', 'foundry'],
    ]);
    w.undeletable.clear();
    await update(FURY, () => 'file', again);
    expect(w.named('Snuff')).toEqual([]);
    expect(await stands()).toBe('sent');
    expect(said((await compare()).differences)).toEqual([]);
  });

  it('one can go from a compendium nothing of the entry goes to any more', async () => {
    brew.feat = [{ name: 'Wick Eater', source: S, entries: ['You eat it.'] }];
    brew.foundryFeat = [
      {
        name: 'Wick Eater',
        source: S,
        subEntities: {
          item: [
            {
              name: 'Tallow',
              source: S,
              type: 'G',
              rarity: 'none',
              entries: ['Yum.'],
            },
          ],
        },
      },
    ];
    await send('Wick Eater');
    expect(line('Wick Eater')!.docs.map((d) => d.split('.')[2])).toEqual([
      'feat',
      'item',
    ]);
    delete brew.foundryFeat;
    const c = await compare('Wick Eater');
    expect(said(c.differences)).toContainEqual([
      'Tallow',
      'Not in this file any more',
      'file',
      'foundry',
    ]);
    await update('Wick Eater', () => 'file', c);
    expect(w.named('Tallow')).toEqual([]);
    expect(line('Wick Eater')!.docs).toHaveLength(1);
    expect(said((await compare('Wick Eater')).differences)).toEqual([]);
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
    expect(w.named('Tallow')).toHaveLength(1);
  });

  it('a new one goes into a compendium made for it, which Undo leaves empty', async () => {
    brew.feat = [{ name: 'Wick Eater', source: S, entries: ['You eat it.'] }];
    await send('Wick Eater');
    const before = { docs: contents(), rows: kept().rows };
    brew.foundryFeat = [
      {
        name: 'Wick Eater',
        source: S,
        subEntities: {
          item: [
            {
              name: 'Tallow',
              source: S,
              type: 'G',
              rarity: 'none',
              entries: ['Yum.'],
            },
          ],
        },
      },
    ];
    const c = await compare('Wick Eater');
    expect(said(c.differences)).toContainEqual([
      'Tallow',
      'New',
      'file',
      'file',
    ]);
    // Left out, no compendium is made for it.
    w.log.length = 0;
    await update('Wick Eater', () => 'foundry', c);
    expect(w.log).toEqual([]);
    // With only what links to it picked, the link has somewhere to go once it's there.
    await update('Wick Eater', (d) =>
      d.heading === 'Tallow' ? 'foundry' : 'file',
    );
    expect(JSON.stringify(doc('Wick Eater'))).toContain(
      'Compendium.world.item.Item.',
    );
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
    w.drop('world.item');
    await update('Wick Eater', () => 'file');
    expect(line('Wick Eater')!.docs).toContain(
      `Compendium.world.item.Item.${String(doc('Tallow')._id)}`,
    );
    expect(JSON.stringify([...w.docs.values()])).not.toContain(
      'Compendium.new.',
    );
    expect(await stands('Wick Eater')).toBe('sent');
    expect(said((await compare('Wick Eater')).differences)).toEqual([]);
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
    expect(contents()).toEqual(before.docs);
    expect(w.kinds.has('world.item')).toBe(true);
  });

  it("a feature another entry has now isn't offered for removal", async () => {
    await send(FURY);
    await send('Spark');
    // As one it once brought along would be; the spell's row has it.
    line()!.docs.push(line('Spark')!.docs[0]);
    expect(said((await compare()).differences)).toEqual([]);
  });
});

describe('what Foundry refuses', () => {
  const texts = (...all: string[]) =>
    all.forEach(
      (e, i) => void (list(brew, 'subclassFeature')[i].entries = [e]),
    );

  it('keeps its old version and copy, and is named', async () => {
    await send(FURY);
    const was = kept();
    const old = contents();
    texts('You drip on.', 'You go very dark.');
    w.refuse.add('Hot Wax');
    const out = await update();
    const id = String(doc('Hot Wax')._id);
    expect(out.packs[0].failed).toEqual([
      { id, name: 'Hot Wax', error: 'no (the earlier one was kept)' },
    ]);
    expect(contents()[`world.class/${id}`]).toEqual(old[`world.class/${id}`]);
    const pack = `${WORLD.key} world.class`;
    expect(disk.copies[pack][id]).toEqual(was.copies[pack][id]);
    // The entry isn't whole, so its line is the old one; what went has its new copy.
    expect(line()).toEqual(was.rows![idOf(FURY)]);
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Description', 'file', 'file'],
    ]);
    w.refuse.clear();
    await update();
    expect(text(doc('Hot Wax'))).toContain('drip on');
    expect(await stands()).toBe('sent');
  });

  it('is told by what is there: of two by one name, the other has its new copy', async () => {
    // The subclass and one of its features.
    list(brew, 'subclassFeature')[1] = {
      ...feature('Guild of Fury', 7),
      entries: ['You rage.'],
    };
    const refs = list(brew, 'subclass')[0].subclassFeatures as string[];
    refs[1] = featureRef('Guild of Fury', 7);
    await send(FURY);
    const [own, rage] = ['subclass', 'feat'].map((type) =>
      w.named('Guild of Fury').find((d) => d.type === type)!,
    );
    const gutter = String(doc('Gutter')._id);
    texts('You drip.', 'You rage on.');
    refs.pop();
    w.refuse.add(String(rage._id));
    await update(FURY, () => 'file');
    const sent = (d: Obj) =>
      disk.copies[`${WORLD.key} world.class`][String(d._id)].sent;
    expect(text(sent(rage))).toBe('<p>You rage.</p>');
    expect([
      JSON.stringify(own).includes(gutter),
      JSON.stringify(sent(own)).includes(gutter),
    ]).toEqual([true, false]);
    expect(said((await compare()).differences)).toEqual([
      ['Guild of Fury', 'Description', 'file', 'file'],
    ]);
  });

  it("one that couldn't be put back either is back after Undo", async () => {
    await send(FURY);
    const old = contents();
    const id = String(doc('Hot Wax')._id);
    texts('You drip on.');
    w.refuse.add('Hot Wax');
    w.lost.add('Hot Wax');
    const out = await update();
    expect(out.packs[0].failed).toEqual([
      expect.objectContaining({ id, name: 'Hot Wax', lost: true }),
    ]);
    expect(w.named('Hot Wax')).toEqual([]);
    w.refuse.clear();
    w.lost.clear();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(contents()).toEqual(old);
  });
});

describe('an update that stops partway', () => {
  /** The deck's table and its cards are in two compendia; both change. */
  const changeDeck = () => {
    list(brew, 'deck')[0].entries = ['Draw two.'];
    list(brew, 'card')[0].entries = ['You sneeze twice.'];
  };
  /** Closes the world once the table is written and read back. */
  const closesAfterTable = () => {
    w.hooks.before = (action, pack) => {
      if (action === 'write' && pack === 'world.card') w.state.closed = true;
    };
  };
  const reopen = () => {
    w.state.closed = false;
    w.hooks.before = () => undefined;
  };

  it('the world closes after the first compendium: that one has its new copy, the other its old one, and Undo puts the first back', async () => {
    await send('Soot Deck');
    const old = contents();
    const was = kept();
    changeDeck();
    closesAfterTable();
    await expect(update('Soot Deck')).rejects.toThrow('Foundry went away.');
    reopen();
    const copyOf = (pack: string) =>
      Object.values(disk.copies[`${WORLD.key} ${pack}`])[0];
    expect(JSON.stringify(copyOf('world.deck').sent)).toContain('Draw two');
    expect(copyOf('world.card')).toEqual(
      Object.values(was.copies[`${WORLD.key} world.card`])[0],
    );
    expect(line('Soot Deck')).toEqual(was.rows![idOf('Soot Deck')]);
    // What's left is what a new update would write.
    expect(
      said((await compare('Soot Deck')).differences).map((d) => d.slice(1)),
    ).toEqual([['Text', 'file', 'file']]);
    expect(await undoUpdate(target('Soot Deck'), {}, w.io)).toBe('done');
    expect(contents()).toEqual(old);
    expect(kept()).toEqual(was);
  });

  it("with the world away before what it wrote can be read back, the copies still tell the GM's edits from the file's changes", async () => {
    await send(FURY);
    fileDice(3);
    gmRange('60');
    const c = await compare();
    let written = false;
    w.hooks.before = (action) => {
      if (action === 'read' && written) throw new Error('It took too long.');
      written ||= action === 'write';
    };
    await update(FURY, undefined, c);
    w.hooks.before = () => undefined;
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    expect(await stands()).toBe('sent');
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect([dice(button()), range(button())]).toEqual([1, '60']);
  });

  it("doesn't start when what undoes it can't be saved", async () => {
    await send(FURY);
    fileDice(3);
    const before = [contents(), kept()];
    const c = await compare();
    disk.noUndo = true;
    // Room again by the time a compendium is next read, right before it's written.
    let reads = 0;
    w.hooks.before = () => void (++reads === 2 && (disk.noUndo = false));
    await expect(update(FURY, undefined, c)).rejects.toThrow(
      'The disk is full.',
    );
    expect([contents(), kept()]).toEqual(before);
  });

  it("copies that can't be saved are a warning, and nothing is picked the next time", async () => {
    await send(FURY);
    fileDice(3);
    gmRange('60');
    disk.noCopies = true;
    const out = await update();
    disk.noCopies = false;
    expect(out.warnings.join()).toContain(
      "Couldn't keep a copy of what was updated",
    );
    // Told by the last copies, which are of the send before.
    expect(said((await compare()).differences)).toEqual([
      ['Hot Wax', 'Range', 'foundry', 'foundry'],
    ]);
    expect(await stands()).toBe('changed');
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect([dice(button()), range(button())]).toEqual([1, '60']);
  });

  it("copies that can't be saved don't make what was deleted in Foundry new", async () => {
    await send(FURY);
    w.remove('Snuff');
    fileDice(3);
    disk.noCopies = true;
    await update();
    disk.noCopies = false;
    expect(said((await compare()).differences)).toEqual([
      ['Snuff', 'Removed in Foundry', 'foundry', 'foundry'],
    ]);
    await update();
    expect(w.named('Snuff')).toEqual([]);
  });
});

describe('links between the documents of an entry', () => {
  it("follow a part whose id is Foundry's, and stay alive after the next update", async () => {
    await send('Soot Deck');
    // Its cards were sent with other page ids: an older build's, or another name for a card.
    const renameIds = (value: Obj): Obj =>
      JSON.parse(
        JSON.stringify(value).replaceAll(ashId, 'pageOfAsh0000001'),
      ) as Obj;
    const cards = () =>
      [...w.docs].find(([k]) => k.startsWith('world.card/'))![1];
    const ashId = String((cards().pages as Obj[])[0]._id);
    for (const [k, d] of w.docs) w.docs.set(k, renameIds(d));
    disk.copies = renameIds(disk.copies) as typeof disk.copies;
    expect(said((await compare('Soot Deck')).differences)).toEqual([]);
    list(brew, 'deck')[0].entries = ['Draw two.'];
    list(brew, 'card')[0].entries = ['You sneeze twice.'];
    for (const count of ['twice', 'thrice']) {
      list(brew, 'card')[0].entries = [`You sneeze ${count}.`];
      list(brew, 'card')[1].entries = [
        `You are ${count} as warm. {@card Ash|Soot Deck|${S}}`,
      ];
      await update('Soot Deck');
      const table = [...w.docs].find(([k]) => k.startsWith('world.deck/'))![1];
      expect(
        (table.results as Obj[]).map((r) =>
          String(r.documentUuid).split('.').at(-1),
        ),
      ).toEqual((cards().pages as Obj[]).map((p) => p._id));
      expect((cards().pages as Obj[])[0]._id).toBe('pageOfAsh0000001');
      expect(said((await compare('Soot Deck')).differences)).toEqual([]);
    }
  });

  it('to an entry the world has not got are none, as in a send, and new once it has it', async () => {
    brew.monster = [wisp(`It knows {@spell Spark|${S}}.`)];
    await send('Ember Wisp');
    expect(said((await compare('Ember Wisp')).differences)).toEqual([]);
    brew.monster = [wisp(`It really knows {@spell Spark|${S}}.`)];
    await update('Ember Wisp');
    expect(JSON.stringify(doc('Ember Wisp'))).toContain('really knows');
    expect(said((await compare('Ember Wisp')).differences)).toEqual([]);
    await send('Spark');
    expect(said((await compare('Ember Wisp')).differences)).toEqual([
      ['Ember Wisp › Lit', 'Description', 'file', 'file'],
    ]);
    await update('Ember Wisp');
    expect(JSON.stringify(doc('Ember Wisp'))).toContain(
      'Compendium.world.spell.Item.',
    );
    expect(await stands('Ember Wisp')).toBe('sent');
  });

  it('go into a compendium the update makes', async () => {
    await send('Soot Deck');
    w.drop('world.card');
    const c = await compare('Soot Deck');
    expect(said(c.differences)).toEqual([
      ['Soot Deck', 'Removed in Foundry', 'foundry', 'foundry'],
    ]);
    // Kept as they are, no compendium is made for the cards.
    w.log.length = 0;
    await update('Soot Deck', undefined, c);
    expect(w.log).toEqual([]);
    const again = await compare('Soot Deck');
    expect(said(again.differences)).toEqual(said(c.differences));
    await update('Soot Deck', () => 'file', again);
    expect(w.log.map((l) => [l.action, l.pack])).toContainEqual([
      'open',
      'world.card',
    ]);
    const page = (w.named('Soot Deck').find((d) => d.pages)!.pages as Obj[])[0];
    expect(
      JSON.stringify(w.named('Soot Deck').find((d) => d.results)),
    ).toContain(`Compendium.world.card.JournalEntry.`);
    expect(
      JSON.stringify(w.named('Soot Deck').find((d) => d.results)),
    ).toContain(String(page._id));
    expect(JSON.stringify([...w.docs.values()])).not.toContain(
      'Compendium.new.',
    );
    expect(said((await compare('Soot Deck')).differences)).toEqual([]);
    expect(await stands('Soot Deck')).toBe('sent');
  });
});

describe("a picture that couldn't be copied", () => {
  beforeEach(() => {
    brew.item = [
      {
        name: 'Moss Ring',
        source: S,
        type: 'RG',
        rarity: 'rare',
        entries: ['A ring.'],
      },
    ];
  });
  /** The ring gets a picture, which Foundry can fetch or not. */
  function addPicture(works: boolean): void {
    list(brew, 'item')[0].hasFluffImages = true;
    brew.itemFluff = [
      {
        name: 'Moss Ring',
        source: S,
        images: [
          {
            type: 'image',
            href: { type: 'external', url: 'https://art.example.com/moss.png' },
          },
        ],
      },
    ];
    w.io.pictures = {
      bridgeFeatures: async () => ['pictureCopy'],
      copyPictures: async (_c, all) => ({
        copied: works ? all.map((p) => p.path) : [],
        present: [],
        failed: works ? [] : all.map((p) => ({ name: p.path, error: 'Gone' })),
        left: [],
      }),
    };
  }

  it("leaves Foundry's, and is offered again", async () => {
    await send('Moss Ring');
    const icon = doc('Moss Ring').img;
    addPicture(false);
    const picture = [['Moss Ring', 'Icon', 'file', 'file']];
    const c = await compare('Moss Ring');
    expect(said(c.differences)).toEqual(picture);
    const out = await update('Moss Ring', undefined, c);
    expect(out.warnings.join()).toContain("couldn't be copied into Foundry");
    expect(doc('Moss Ring').img).toBe(icon);
    expect(said((await compare('Moss Ring')).differences)).toEqual(picture);
    addPicture(true);
    await update('Moss Ring');
    expect(doc('Moss Ring').img).toMatch(/moss-/);
    expect(said((await compare('Moss Ring')).differences)).toEqual([]);
  });

  it("leaves a creature's biography as text and its art as it was, and is offered again", async () => {
    const image = { type: 'image', href: { type: 'external', url: 'https://art.example.com/wisp.png' } };
    const biography = () => ((doc('Ember Wisp').system as Obj).details as { biography: { value: string } }).biography.value;
    addPicture(false);
    brew.monster = [{ ...wisp('It glows.'), fluff: { entries: ['It drifts.'], images: [image] } }];
    await send('Ember Wisp');
    expect(biography()).toBe('<p>It drifts.</p>');
    const c = await compare('Ember Wisp');
    expect(c.differences.map((d) => d.what)).toEqual(['Icon', 'Biography', 'Token art']);
    addPicture(true);
    await update('Ember Wisp');
    expect(biography()).toMatch(/^<p>It drifts\.<\/p><img src="assets\/item-imports\/wisp-/);
    expect(doc('Ember Wisp').img).toMatch(/wisp-/);
    expect(said((await compare('Ember Wisp')).differences)).toEqual([]);
  });

  it('that is there is not copied again to note a version, nor is anything written', async () => {
    addPicture(true);
    await send('Moss Ring');
    line('Moss Ring').hash = 'older';
    const icon = doc('Moss Ring').img;
    const before = contents();
    const copyPictures = vi.fn();
    w.io.pictures!.copyPictures = copyPictures;
    w.log.length = 0;
    const c = await compare('Moss Ring');
    expect(await noteVersion(c, w.io)).toBeNull();
    expect([w.log, copyPictures.mock.calls]).toEqual([[], []]);
    expect(contents()).toEqual(before);
    expect(await stands('Moss Ring')).toBe('sent');
    expect(icon).toMatch(/moss-/);
    expect(said((await compare('Moss Ring')).differences)).toEqual([]);
  });

  it("isn't put over the GM's own the next time, once that was kept", async () => {
    await send('Moss Ring');
    addPicture(false);
    w.edit('Moss Ring', (d) => Object.assign(d, { img: 'theirs.webp' }));
    disk.copies = {};
    await update('Moss Ring', () => 'foundry');
    expect(said((await compare('Moss Ring')).differences)).toEqual([
      ['Moss Ring', 'Icon', 'both', 'foundry'],
    ]);
  });
});

describe('a world whose bridge says its own id', () => {
  /** As the app asks now, of what was sent under the world's address. */
  const known = () => ({ ...target(FURY), world: { ...WORLD, key: 'greyhollow|one', was: WORLD.key } });
  const flows: [string, () => Promise<unknown>][] = [
    ['a comparison', () => compareEntry(known(), w.io)],
    ['an undo', () => undoUpdate(known(), {}, w.io)],
    ['whether there is an undo', () => undoOf(known())],
    ['a send', () => sendTicked({ file: 'f', clientId: 'c', clear: false, ticked: new Set([idOf('Spark')]), world: known().world }, w.io)],
  ];
  it.each(flows)('%s finds what was sent and updated before', async (_, flow) => {
    await send(FURY);
    fileDice(3);
    await update();
    await flow();
    // From here on under its own id alone, as at another address.
    disk.log.worlds = { 'greyhollow|one': disk.log.worlds['greyhollow|one'] };
    const there = { ...known(), world: { ...WORLD, key: 'greyhollow|one' } };
    expect((await compareEntry(there, w.io)).aside).toEqual([]);
    const rows = disk.log.worlds['greyhollow|one'].rows;
    expect(Object.keys(rows)).toContain(idOf(FURY));
    expect(Object.keys(disk.copies).filter((k) => !k.startsWith('greyhollow|one '))).toEqual([]);
    expect(Object.keys(disk.undo).filter((k) => !k.startsWith('greyhollow|one '))).toEqual([]);
  });
});

describe('the book is opened at another address while this one is at work', () => {
  const lostThere = { _id: 'gonegonegonegone', name: 'Only copy' };
  /** What the other address has: an update of the entry that lost a document. */
  async function elsewhere() {
    const at = new Date().toISOString();
    disk.undo[`elsewhere ${idOf(FURY)}`] = {
      row: idOf(FURY), at, packs: { class: 'world.class' }, before: { 'class|gonegonegonegone': lostThere }, wrote: { 'class|gonegonegonegone': 'h' },
      after: {}, copies: {}, line: null, sentAt: '', lost: {},
    };
    await new Promise((go) => setTimeout(go, 5));
  }
  const { saveEntryUndo } = fakeApi;
  afterEach(() => void Object.assign(fakeApi, { saveEntryUndo }));
  /** Opened there just before the `nth` save of an undo from now on. */
  function openAtSave(nth: number) {
    let saves = 0;
    fakeApi.saveEntryUndo = async (file, u) => {
      if (++saves === nth) await fakeApi.getSendLog(file, { ...WORLD, was: 'elsewhere' });
      return saveEntryUndo(file, u);
    };
  }
  const mine = () => disk.undo[`${WORLD.key} ${idOf(FURY)}`];
  const lostNow = () => Object.values(mayBeLost(inEffect(mine()!)!)).map((l) => l.doc.name);

  it.each(['before', 'after'])("an update's own undo stays, opened %s its first save", async (when) => {
    await send(FURY);
    await elsewhere();
    gmRange('60');
    fileDice(3);
    openAtSave(when === 'before' ? 1 : 2);
    await update();
    expect(disk.undo[`elsewhere ${idOf(FURY)}`]).toBeUndefined();
    expect(lostNow()).toEqual(['Only copy']);
    const was = Object.values(inEffect(mine()!)!.before).find((d) => d?.name === 'Hot Wax');
    expect(was && range(button('Flare', was))).toBe('60');
  });

  it.each([1, 2])("an undo doesn't write over what came in before its save %i, and can be tried again", async (nth) => {
    await send(FURY);
    gmRange('60');
    fileDice(3);
    await update();
    await elsewhere();
    openAtSave(nth);
    await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow('Try Undo again');
    expect(lostNow()).toContain('Only copy');
  });
});

describe("a document Foundry has but can't read", () => {
  const SAID = "Foundry has Hot Wax, but can't read it.";

  it("isn't taken for one that's gone, and nothing is written over it", async () => {
    await send(FURY);
    fileDice(3);
    const c = await compare();
    w.unreadable.add('Hot Wax');
    const was = contents();
    await expect(compare()).rejects.toThrow(SAID);
    await expect(update(FURY, undefined, c)).rejects.toThrow(SAID);
    // A send doesn't look first.
    const out = await send(FURY);
    expect(out.packs[0].failed).toEqual([
      expect.objectContaining({
        name: 'Hot Wax',
        error: expect.stringContaining("can't read"),
      }),
    ]);
    const id = String(doc('Hot Wax')._id);
    expect(contents()[`world.class/${id}`]).toEqual(was[`world.class/${id}`]);
    w.unreadable.clear();
    expect(said((await compare()).differences)).toEqual(said(c.differences));
  });

  it('stops Undo, which can be tried again', async () => {
    await send(FURY);
    const was = contents();
    fileDice(3);
    await update();
    const now = contents();
    w.unreadable.add('Hot Wax');
    for (const evenIfChanged of [false, true])
      await expect(
        undoUpdate(target(FURY), { evenIfChanged }, w.io),
      ).rejects.toThrow(SAID);
    expect(contents()).toEqual(now);
    w.unreadable.clear();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(contents()).toEqual(was);
  });
});

describe('undo', () => {
  /** A change of each kind: one written, one made, one removed. */
  async function bigUpdate() {
    await send(FURY, 'Spark');
    gmRange('60');
    fileDice(3);
    list(brew, 'subclassFeature')[1] = {
      ...feature('Taper', 7),
      entries: ['You taper.'],
    };
    (list(brew, 'subclass')[0].subclassFeatures as string[])[1] = featureRef(
      'Taper',
      7,
    );
    const before = { docs: contents(), ...kept() };
    await update(FURY, (d) => (d.what === 'Range' ? 'foundry' : 'file'));
    expect([
      dice(button()),
      w.named('Snuff').length,
      w.named('Taper').length,
    ]).toEqual([3, 0, 1]);
    return before;
  }

  it('puts back the documents, the log line and the copies', async () => {
    const before = await bigUpdate();
    expect(await undoOf(target(FURY))).toEqual({ at: line()!.at, edits: null });
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect({ docs: contents(), ...kept() }).toEqual(before);
    expect(await undoOf(target(FURY))).toBeNull();
    await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(
      'There is no update to undo.',
    );
  });

  it("says so when Foundry changed since, and then does nothing unless it's told to", async () => {
    const before = await bigUpdate();
    gmRange('90');
    const now = [contents(), kept()];
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    expect([contents(), kept()]).toEqual(now);
    expect(await undoUpdate(target(FURY), { evenIfChanged: true }, w.io)).toBe(
      'done',
    );
    expect({ docs: contents(), ...kept() }).toEqual(before);
  });

  it('leaves a document the update never wrote as it is now', async () => {
    await bigUpdate();
    w.edit('Gutter', (d) => setText(d, '<p>Theirs.</p>'));
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(text(doc('Gutter'))).toBe('<p>Theirs.</p>');
  });

  it("says when the compendium is gone, unless there's nothing to put in it", async () => {
    await bigUpdate();
    w.drop('world.class');
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    await expect(
      undoUpdate(target(FURY), { evenIfChanged: true }, w.io),
    ).rejects.toThrow('This compendium is missing in Foundry');

    // One the update made for the entry's first documents there.
    await update('Soot Deck');
    expect(line('Soot Deck')).toBeTruthy();
    w.drop('world.deck');
    w.drop('world.card');
    expect(await undoUpdate(target('Soot Deck'), {}, w.io)).toBe('done');
    expect(line('Soot Deck')).toBeUndefined();
  });

  it('that stops partway can be tried again', async () => {
    const before = await bigUpdate();
    disk.noCopies = true;
    await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(
      'The disk is full.',
    );
    expect(contents()).toEqual(before.docs);
    disk.noCopies = false;
    w.log.length = 0;
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    // The documents were back already.
    expect(w.log).toEqual([]);
    expect({ docs: contents(), ...kept() }).toEqual(before);
  });

  it("names what Foundry won't take back or delete, and keeps the undo", async () => {
    const before = await bigUpdate();
    w.undeletable.add('Taper');
    w.refuse.add('Snuff');
    await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(
      /didn't put these back: (Taper, Snuff|Snuff, Taper)\./,
    );
    w.undeletable.clear();
    w.refuse.clear();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect({ docs: contents(), ...kept() }).toEqual(before);
  });

  it('keeps the line of an entry sent since', async () => {
    await bigUpdate();
    await send('Spark');
    const spark = line('Spark');
    const { at } = disk.log.worlds[WORLD.key];
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(line('Spark')).toEqual(spark);
    expect(disk.log.worlds[WORLD.key].at).toBe(at);
  });
});

/** As a world that's back. */
const reopen = () => {
  w.state.closed = false;
  Object.assign(w.hooks, {
    before: () => undefined,
    deleted: () => undefined,
    written: () => undefined,
  });
  w.refuse.clear();
  w.lost.clear();
};
const close = () => void (w.state.closed = true);
const say = (feature: string, text: string) =>
  void (list(brew, 'subclassFeature').find((f) => f.name === feature)!.entries =
    [text]);

describe('a document an update lost', () => {
  const losses: [string, () => void][] = [
    [
      "refused, and the old one didn't go back",
      () => {
        w.refuse.add('Hot Wax');
        w.lost.add('Hot Wax');
      },
    ],
    [
      'the world closed between the delete and the create',
      () => void (w.hooks.deleted = close),
    ],
  ];
  /** Hot Wax, with the GM's range, is lost by an update of its dice. */
  async function lose(how: () => void) {
    await send(FURY);
    gmRange('60');
    fileDice(3);
    const c = await compare();
    how();
    await update(FURY, undefined, c).catch(() => undefined);
    reopen();
    expect(w.named('Hot Wax')).toEqual([]);
  }

  it.each(losses)(
    "%s: it's named, later updates leave it alone, and Undo puts it back",
    async (_, how) => {
      await lose(how);
      for (const words of ['You go very dark.', 'You go quite dark.']) {
        say('Snuff', words);
        const c = await compare();
        expect(c.lost.map((l) => l.name)).toEqual(['Hot Wax']);
        expect(said(c.differences)).toEqual([
          ['Snuff', 'Description', 'file', 'file'],
        ]);
        await update(FURY, undefined, c);
        expect(text(doc('Snuff'))).toContain(words);
        expect(w.named('Hot Wax')).toEqual([]);
      }
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(text(doc('Snuff'))).toContain('very dark');
      expect([dice(button()), range(button())]).toEqual([1, '60']);
      const after = await compare();
      expect(after.lost).toEqual([]);
      expect(said(after.differences)).toEqual([
        ['Hot Wax', 'Damage', 'file', 'file'],
        ['Hot Wax', 'Range', 'foundry', 'foundry'],
        ['Snuff', 'Description', 'file', 'file'],
      ]);
    },
  );

  it.each(losses)(
    '%s: Undo puts it back with nothing else to do',
    async (_, how) => {
      await lose(how);
      await update();
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(range(button())).toBe('60');
    },
  );

  it("goes back into the entry's line too, once it has left the file", async () => {
    await lose(losses[0][1]);
    const id = line()!.docs.find(
      (d) =>
        Object.values(disk.undo)[0]!.before[`class|${d.split('.').at(-1)}`],
    )!;
    const refs = list(brew, 'subclass')[0].subclassFeatures as string[];
    list(brew, 'subclassFeature').shift();
    brew.foundrySubclassFeature = [];
    refs.shift();
    say('Snuff', 'You go very dark.');
    await update();
    // Also when the documents are back and the copies can't be saved yet.
    disk.noCopies = true;
    await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(
      'The disk is full.',
    );
    disk.noCopies = false;
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(range(button())).toBe('60');
    expect(line()!.docs).toContain(id);
  });

  it.each([
    ['', false, 'foundry'],
    // Its copy is of the send before, and the file has changed since.
    [', also when its copy could not be saved', true, 'both'],
  ])(
    "one deleted in Foundry after the update went through is the creator's removal%s",
    async (_, noCopies, under) => {
      await send(FURY);
      fileDice(3);
      disk.noCopies = noCopies;
      await update();
      disk.noCopies = false;
      w.remove('Hot Wax');
      const c = await compare();
      expect(c.lost).toEqual([]);
      expect(said(c.differences)).toEqual([
        ['Hot Wax', 'Removed in Foundry', under, 'foundry'],
      ]);
    },
  );

  it("put back by the Undo of a later update that stopped, then deleted in Foundry, is the creator's removal", async () => {
    await lose(losses[1][1]);
    say('Snuff', 'You go very dark.');
    const c = await compare();
    // Written, and never read back: the update before it is still kept.
    w.hooks.written = close;
    await update(FURY, undefined, c).catch(() => undefined);
    reopen();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(range(button())).toBe('60');
    w.remove('Hot Wax');
    expect((await compare()).lost).toEqual([]);
  });

  describe('carried by a later update, and sent again since', () => {
    beforeEach(async () => {
      await lose(losses[1][1]);
      say('Snuff', 'You go very dark.');
      await update();
      await send(FURY);
      expect([dice(button()), range(button())]).toEqual([3, '30']);
    });
    const goOn = () => undoUpdate(target(FURY), { evenIfChanged: true }, w.io);

    it('Undo says so, and told to go on it puts back the old one', async () => {
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
      expect(await goOn()).toBe('done');
      expect([dice(button()), range(button())]).toEqual([1, '60']);
      expect(disk.undo[`${WORLD.key} ${idOf(FURY)}`]).toBeNull();
    });

    it('is lost once more when that Undo stops after deleting it, and goes back with the next', async () => {
      w.hooks.deleted = close;
      await expect(goOn()).rejects.toThrow('Foundry went away.');
      reopen();
      expect((await compare()).lost.map((l) => l.name)).toContain('Hot Wax');
      expect(await goOn()).toBe('done');
      expect([dice(button()), range(button())]).toEqual([1, '60']);
    });
  });

  it("isn't lost any more once the entry is sent again", async () => {
    await lose(losses[1][1]);
    await send(FURY);
    expect((await compare()).lost).toEqual([]);
    w.remove('Hot Wax');
    const c = await compare();
    expect([c.lost, said(c.differences)]).toEqual([
      [],
      [['Hot Wax', 'Removed in Foundry', 'foundry', 'foundry']],
    ]);
  });

  it('by an undo that stopped there goes back with the next try, or the undo of a next update', async () => {
    await send(FURY);
    gmRange('60');
    fileDice(3);
    await update();
    const stopUndo = async () => {
      w.hooks.deleted = close;
      await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(
        'Foundry went away.',
      );
      reopen();
      expect(w.named('Hot Wax')).toEqual([]);
    };
    await stopUndo();
    expect((await compare()).lost.map((l) => l.name)).toEqual(['Hot Wax']);
    say('Snuff', 'You go very dark.');
    await update();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect([dice(button()), range(button())]).toEqual([1, '60']);

    await update();
    await stopUndo();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect([dice(button()), range(button())]).toEqual([1, '60']);
  });
});

describe("an undo file that can't be read", () => {
  const at = (name = FURY) => `${WORLD.key} ${idOf(name)}`;
  const UNREAD = "couldn't be read";
  /** Two ways, and how to have it back. */
  const ways: [string, (key: string) => () => void][] = [
    [
      'locked',
      (key) => {
        disk.locked.add(key);
        return () => void disk.locked.delete(key);
      },
    ],
    [
      'damaged',
      (key) => {
        const was = disk.undo[key];
        disk.undo[key] = 'damaged' as never;
        return () => void (disk.undo[key] = was);
      },
    ],
  ];

  it.each(ways)(
    '%s: nothing is compared, written or undone, and what it holds is still there',
    async (_, spoil) => {
      await send(FURY);
      gmRange('60');
      fileDice(3);
      const c = await compare();
      w.hooks.deleted = close;
      await update(FURY, undefined, c).catch(() => undefined);
      reopen();
      say('Snuff', 'You go very dark.');
      const next = await compare();
      expect(next.lost.map((l) => l.name)).toEqual(['Hot Wax']);
      const mend = spoil(at());
      const was = structuredClone([contents(), kept(), disk.undo]);
      await expect(compare()).rejects.toThrow(UNREAD);
      await expect(update(FURY, undefined, next)).rejects.toThrow(UNREAD);
      await expect(undoOf(target(FURY))).rejects.toThrow(UNREAD);
      await expect(undoUpdate(target(FURY), {}, w.io)).rejects.toThrow(UNREAD);
      expect([contents(), kept(), disk.undo]).toEqual(was);
      mend();
      await update(FURY, undefined, next);
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(range(button())).toBe('60');
    },
  );

  it.each(
    ways.flatMap(([how, spoil]) => [
      [how, 'before the first write', 'read', false, spoil] as const,
      [how, 'after a write', 'write', true, spoil] as const,
    ]),
  )(
    '%s %s: the update stops there and says so, and Undo works once it can be read',
    async (_how, _when, action, wrote, spoil) => {
      await send(FURY);
      gmRange('60');
      fileDice(3);
      const old = contents();
      const c = await compare();
      let mend: (() => void) | undefined;
      w.hooks.before = (asked) => {
        if (asked === action && disk.undo[at()]) mend ??= spoil(at());
      };
      await expect(update(FURY, undefined, c)).rejects.toThrow(
        /stopped partway.*couldn't be read/,
      );
      reopen();
      expect(dice(button())).toBe(wrote ? 3 : 1);
      mend!();
      if (wrote) expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(contents()).toEqual(old);
    },
  );

  it.each(ways)(
    "%s, of an entry that doesn't have the document: that stops nothing",
    async (_, spoil) => {
      await send(FURY, 'Spark');
      list(brew, 'spell')[0].level = 2;
      await update('Spark');
      spoil(at('Spark'));
      w.remove('Snuff');
      gmRange('60');
      fileDice(3);
      const c = await compare();
      expect(c.unsure).toEqual([]);
      expect(said(c.differences)).toContainEqual([
        'Snuff',
        'Removed in Foundry',
        'foundry',
        'foundry',
      ]);
      w.hooks.deleted = close;
      await update(FURY, undefined, c).catch(() => undefined);
      reopen();
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(range(button())).toBe('60');
    },
  );
});

describe('Undo after something was sent', () => {
  const tallow = (text = 'Yum.'): Obj => ({
    name: 'Tallow',
    source: S,
    type: 'G',
    rarity: 'none',
    entries: [text],
  });
  /** Two feats that hand out the same item. */
  const feats = (item?: Obj) => {
    const names = ['Wick Eater', 'Wax Eater'];
    brew.feat = names.map((name) => ({ name, source: S, entries: ['Eat.'] }));
    brew.foundryFeat = item
      ? names.map((name) => ({
          name,
          source: S,
          subEntities: { item: [item] },
        }))
      : [];
  };

  it("an item deleted in Foundry isn't new to another entry that was updated since, once this one is undone", async () => {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    w.remove('Tallow');
    list(brew, 'feat')[0].entries = ['Eat some.'];
    await update('Wick Eater');
    await update('Wax Eater');
    await update('Wick Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
    for (const name of ['Wick Eater', 'Wax Eater'])
      expect(said((await compare(name)).differences)).toContainEqual([
        'Tallow',
        'Removed in Foundry',
        'foundry',
        'foundry',
      ]);
  });

  it('a part saved from an item another entry shares is still that part, once this one is undone', async () => {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    const id = 'gmMelt0000000000';
    w.edit(
      'Tallow',
      (d) =>
        void (system(d).activities = {
          [id]: { ...flare('Melt'), _id: id },
        }),
    );
    const c = await compare('Wick Eater');
    const edit = editFrom(c, c.added[0]);
    if ('no' in edit) throw new Error(edit.no);
    await fakeApi.changeSavedEdits('f', { add: [edit] });
    list(brew, 'feat')[0].entries = ['Eat some.'];
    await update('Wick Eater');
    await update('Wax Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
    expect(said((await compare('Wax Eater')).differences)).toEqual([]);
    expect(said((await compare('Wick Eater')).differences)).toEqual([
      ['Wick Eater', 'Description', 'file', 'file'],
    ]);
  });

  it('the entry itself: it says so, and told to go on it keeps that line and its copies', async () => {
    await send(FURY);
    fileDice(3);
    await update();
    list(brew, 'subclassFeature')[1] = {
      ...feature('Taper', 7),
      entries: ['You taper.'],
    };
    (list(brew, 'subclass')[0].subclassFeatures as string[])[1] = featureRef(
      'Taper',
      7,
    );
    await send(FURY);
    const [docs, sent] = [contents(), kept()];
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    expect([contents(), kept()]).toEqual([docs, sent]);
    expect(await undoUpdate(target(FURY), { evenIfChanged: true }, w.io)).toBe(
      'done',
    );
    expect(dice(button())).toBe(1);
    expect(w.named('Taper')).toHaveLength(1);
    // Snuff has left the file since, so its copy is still the update's.
    const snuff = String(doc('Snuff')._id);
    const without = ({ copies, ...rest }: ReturnType<typeof kept>) => {
      delete copies[`${WORLD.key} world.class`][snuff];
      return { copies, ...rest };
    };
    expect(without(kept())).toEqual(without(sent));
  });

  it('another entry that shares a new item: it says so, and never deletes the item', async () => {
    feats();
    await send('Wick Eater', 'Wax Eater');
    feats(tallow());
    await update('Wick Eater');
    await send('Wax Eater');
    const uuid = line('Wax Eater')!.docs.find((d) => d.includes('.item.'))!;
    expect(uuid.endsWith(String(doc('Tallow')._id))).toBe(true);
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
    expect(
      await undoUpdate(target('Wick Eater'), { evenIfChanged: true }, w.io),
    ).toEqual({ kept: ['Tallow'] });
    expect(w.named('Tallow')).toHaveLength(1);
    expect(said((await compare('Wax Eater')).differences)).toEqual([]);
  });

  /** Wax Eater's update loses Tallow with an edit made after Wick Eater's update wrote it. */
  async function loseLater() {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    feats(tallow('Delicious.'));
    let c = await compare('Wick Eater');
    // Written, and never read back.
    w.hooks.written = close;
    await update('Wick Eater', undefined, c).catch(() => undefined);
    reopen();
    w.edit('Tallow', (d) => void ((system(d).price as Obj).value = 7));
    feats(tallow('Divine.'));
    c = await compare('Wax Eater');
    w.hooks.deleted = close;
    await update('Wax Eater', () => 'file', c).catch(() => undefined);
    reopen();
    expect(w.named('Tallow')).toEqual([]);
  }
  const price = () => (system(doc('Tallow')).price as Obj).value;
  const goOn = (name: string) =>
    undoUpdate(target(name), { evenIfChanged: true }, w.io);

  it("an item another entry's update lost later: that one's undo has it as it was last, so this one says so", async () => {
    await loseLater();
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
    expect(await undoUpdate(target('Wax Eater'), {}, w.io)).toBe('done');
    expect(price()).toBe(7);
  });

  it('told to go on it leaves that item out and names it, and the other Undo still puts it back', async () => {
    await loseLater();
    expect(await goOn('Wick Eater')).toEqual({ kept: ['Tallow'] });
    expect(w.named('Tallow')).toEqual([]);
    expect(await undoOf(target('Wick Eater'))).toBeNull();
    list(brew, 'feat')[1].entries = ['Eat it all.'];
    const c = await compare('Wax Eater');
    expect(c.lost.map((l) => l.name)).toEqual(['Tallow']);
    await update('Wax Eater', undefined, c);
    expect(await undoUpdate(target('Wax Eater'), {}, w.io)).toBe('done');
    expect(price()).toBe(7);
  });

  it("nor is an item written that an undo file which can't be read may have; this undo stays, in case it's the only one", async () => {
    await loseLater();
    const theirs = `${WORLD.key} ${idOf('Wax Eater')}`;
    disk.locked.add(theirs);
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
    expect(await goOn('Wick Eater')).toEqual({
      kept: ['Tallow'],
      unread: [expect.stringContaining('wax eater')],
    });
    expect(w.named('Tallow')).toEqual([]);
    expect(await undoOf(target('Wick Eater'))).not.toBeNull();
    disk.locked.clear();
    expect(await goOn('Wick Eater')).toEqual({ kept: ['Tallow'] });
    expect(await undoOf(target('Wick Eater'))).toBeNull();
    expect(await undoUpdate(target('Wax Eater'), {}, w.io)).toBe('done');
    expect(price()).toBe(7);
  });

  it("an item missing while an undo file that may have it can't be read isn't called removed: it has no pick", async () => {
    await loseLater();
    disk.undo[`${WORLD.key} ${idOf('Wax Eater')}`] = 'damaged' as never;
    // Its own record lost nothing, as far as this entry goes.
    disk.undo[`${WORLD.key} ${idOf('Wick Eater')}`] = null;
    const c = await compare('Wick Eater');
    expect(said(c.differences)).toEqual([
      ['Tallow', 'Removed in Foundry', expect.anything(), null],
    ]);
    expect(c.unsure.map(({ name, files }) => [name, files])).toEqual([
      ['Tallow', [`${WORLD.key} ${idOf('Wax Eater')}.json`]],
    ]);
    await update('Wick Eater', () => 'foundry', c);
    expect(w.named('Tallow')).toEqual([]);
  });

  describe('an item another entry shares, lost with an edit made in Foundry', () => {
    const eats = (name: string, words: string) =>
      void (list(brew, 'feat').find((f) => f.name === name)!.entries = [words]);
    beforeEach(async () => {
      feats(tallow());
      await send('Wick Eater', 'Wax Eater');
      w.edit('Tallow', (d) => setText(d, '<p>Theirs.</p>'));
      w.edit('Tallow', (d) => void ((system(d).price as Obj).value = 7));
      feats(tallow('Delicious.'));
      const c = await compare('Wick Eater');
      w.hooks.deleted = close;
      await expect(update('Wick Eater', () => 'file', c)).rejects.toThrow(
        'Foundry went away.',
      );
      reopen();
      expect(w.named('Tallow')).toEqual([]);
    });
    const goesBack = async () => {
      expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('done');
      expect(text(doc('Tallow'))).toContain('Theirs');
      for (const name of ['Wick Eater', 'Wax Eater']) {
        const c = await compare(name);
        expect([c.lost, c.noCopy]).toEqual([[], false]);
        expect(
          said(c.differences).filter(([heading]) => heading === 'Tallow'),
        ).toContainEqual(['Tallow', 'Price', 'foundry', 'foundry']);
      }
    };

    it("isn't that entry's removal, and goes back after that entry and its own were updated", async () => {
      eats('Wax Eater', 'Eat it all.');
      const c = await compare('Wax Eater');
      expect(c.lost).toEqual([
        {
          key: expect.stringMatching(/^item\|/),
          name: 'Tallow',
          row: idOf('Wick Eater'),
          // Its edit stays in the app with that entry's Undo.
          undo: 'can',
          keptBy: idOf('Wick Eater'),
        },
      ]);
      expect(said(c.differences).map(([heading]) => heading)).toEqual([
        'Wax Eater',
      ]);
      await update('Wax Eater', undefined, c);
      eats('Wick Eater', 'Eat some.');
      const own = await compare('Wick Eater');
      expect(own.lost.map(({ name, row }) => [name, row])).toEqual([
        ['Tallow', undefined],
      ]);
      await update('Wick Eater', undefined, own);
      await goesBack();
    });

    it('goes back after its own entry was updated, and then that one', async () => {
      eats('Wick Eater', 'Eat some.');
      await update('Wick Eater');
      eats('Wax Eater', 'Eat it all.');
      await update('Wax Eater');
      await goesBack();
      // That one never had it in its own undo.
      expect(await undoUpdate(target('Wax Eater'), {}, w.io)).toBe('done');
      expect(text(doc('Tallow'))).toContain('Theirs');
    });

    it("sent again with that one, then deleted in Foundry, is the creator's removal, which Undo asks about", async () => {
      eats('Wick Eater', 'Eat some.');
      await update('Wick Eater');
      await send('Wax Eater');
      w.remove('Tallow');
      for (const name of ['Wick Eater', 'Wax Eater']) {
        const c = await compare(name);
        expect([c.lost, said(c.differences)]).toEqual([
          [],
          [['Tallow', 'Removed in Foundry', 'foundry', 'foundry']],
        ]);
      }
      expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
      expect(w.named('Tallow')).toEqual([]);
    });
  });

  it('another entry that shares a changed item: told to go on, the copy of that send stays', async () => {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    feats(tallow('Delicious.'));
    await update('Wick Eater');
    await send('Wax Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
    await undoUpdate(target('Wick Eater'), { evenIfChanged: true }, w.io);
    expect(text(doc('Tallow'))).toContain('Yum');
    // Read as an edit since that send, not as the file's change.
    expect(said((await compare('Wax Eater')).differences)).toEqual([
      ['Tallow', 'Description', 'foundry', 'foundry'],
    ]);
  });

  it("another entry's, hidden by an update that wrote nothing", async () => {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    feats(tallow('Delicious.'));
    await update('Wick Eater');
    await send('Wax Eater');
    await update('Wick Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
  });

  it("another entry's whose copies couldn't be kept, hidden by an update that wrote nothing", async () => {
    feats(tallow());
    await send('Wick Eater', 'Wax Eater');
    feats(tallow('Delicious.'));
    await update('Wick Eater');
    disk.noCopies = true;
    await send('Wax Eater');
    disk.noCopies = false;
    await update('Wick Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
  });

  it('a new item an update of another entry found there: it says so, and leaves the item', async () => {
    feats();
    await send('Wick Eater', 'Wax Eater');
    feats(tallow());
    await update('Wick Eater');
    await update('Wax Eater');
    expect(await undoUpdate(target('Wick Eater'), {}, w.io)).toBe('changed');
    expect(
      await undoUpdate(target('Wick Eater'), { evenIfChanged: true }, w.io),
    ).toEqual({ kept: ['Tallow'] });
    expect(w.named('Tallow')).toHaveLength(1);
  });

  it('one hidden by an update that wrote nothing', async () => {
    await send(FURY);
    fileDice(3);
    await update();
    fileDice(4);
    await send(FURY);
    await update();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
  });

  it('what it made, sent again and hidden by an update that wrote nothing: told to go on, it stays, and so does the line', async () => {
    await send(FURY);
    list(brew, 'subclassFeature')[1] = {
      ...feature('Taper', 7),
      entries: ['You taper.'],
    };
    (list(brew, 'subclass')[0].subclassFeatures as string[])[1] = featureRef(
      'Taper',
      7,
    );
    await update();
    await send(FURY);
    await update();
    const sent = line();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    const got = await undoUpdate(target(FURY), { evenIfChanged: true }, w.io);
    expect(w.named('Taper')).toHaveLength(1);
    expect(got).toEqual({ kept: ['Taper'] });
    expect(line()).toEqual(sent);
  });

  it('the journal of spell lists, which goes with every subclass and is in no line, stays too', async () => {
    const spells = [{ expanded: { s1: [`spark|${S}`] } }];
    list(brew, 'subclass').push({
      ...of,
      name: 'Guild of Calm',
      shortName: 'Calm',
      subclassFeatures: [],
    });
    const calm = 'Guild of Calm (Chandler)';
    await send(FURY, calm);
    for (const s of list(brew, 'subclass')) s.additionalSpells = spells;
    await update();
    expect(w.named('Spell Lists')).toHaveLength(1);
    await send(calm);
    await update();
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    const got = await undoUpdate(target(FURY), { evenIfChanged: true }, w.io);
    expect(w.named('Spell Lists')).toHaveLength(1);
    expect(got).toEqual({ kept: ['Spell Lists'] });
    expect(said((await compare(calm)).differences)).toEqual([]);
  });

  describe('the journal of spell lists an update of another entry found there', () => {
    const CALM = 'Guild of Calm (Chandler)';
    /** The Fury's update makes the journal, and the Calm's finds it there. */
    async function found() {
      list(brew, 'subclass').push({
        ...of,
        name: 'Guild of Calm',
        shortName: 'Calm',
        subclassFeatures: [`Hush|Chandler|${S}|Calm|${S}|3`],
      });
      const hush = {
        ...feature('Hush', 3),
        subclassShortName: 'Calm',
        entries: ['You hush.'],
      };
      list(brew, 'subclassFeature').push(hush);
      await send(FURY, CALM);
      for (const s of list(brew, 'subclass'))
        s.additionalSpells = [{ expanded: { s1: [`spark|${S}`] } }];
      await update(FURY);
      // Something of its own to write, so there's an update of it to undo.
      hush.entries = ['You whisper.'];
      await update(CALM);
    }
    const journals = () => w.named('Spell Lists').length;

    it("stays when the Fury's update is undone first, and the Calm's after it", async () => {
      await found();
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
      expect(
        await undoUpdate(target(FURY), { evenIfChanged: true }, w.io),
      ).toEqual({ kept: ['Spell Lists'] });
      expect(journals()).toBe(1);
      expect(said((await compare(CALM)).differences)).toEqual([]);
      expect(await undoUpdate(target(CALM), {}, w.io)).toBe('done');
      expect(journals()).toBe(1);
    });

    it("stays when the Fury's next update wrote nothing", async () => {
      await found();
      await update(FURY);
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
      expect(
        await undoUpdate(target(FURY), { evenIfChanged: true }, w.io),
      ).toEqual({ kept: ['Spell Lists'] });
    });

    it("goes once the Calm's update is undone first", async () => {
      await found();
      expect(await undoUpdate(target(CALM), {}, w.io)).toBe('done');
      expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
      expect(journals()).toBe(0);
    });
  });

  it("what it made stays for another try while the book can't be read to tell whose it is", async () => {
    await send(FURY, 'Spark');
    list(brew, 'subclassFeature')[1] = {
      ...feature('Taper', 7),
      entries: ['You taper.'],
    };
    (list(brew, 'subclass')[0].subclassFeatures as string[])[1] = featureRef(
      'Taper',
      7,
    );
    await update(FURY);
    await update('Spark');
    disk.noEdits = true;
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    expect(
      await undoUpdate(target(FURY), { evenIfChanged: true }, w.io),
    ).toEqual({
      kept: ['Taper'],
      unread: ["f: foundry-edits.json couldn't be read."],
    });
    expect(w.named('Taper')).toHaveLength(1);
    disk.noEdits = false;
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(w.named('Taper')).toEqual([]);
  });

  it("an entry updated since that hasn't the journal doesn't hold it", async () => {
    await send(FURY, 'Spark');
    list(brew, 'subclass')[0].additionalSpells = [
      { expanded: { s1: [`spark|${S}`] } },
    ];
    await update(FURY);
    await update('Spark');
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(w.named('Spell Lists')).toEqual([]);
  });
});

describe('an update of more than one write', () => {
  const names = Array.from({ length: 30 }, (_, i) => `Drop ${i + 1}`);
  const drops = (say: string) => {
    brew.subclassFeature = names.map((n, i) => ({
      ...feature(n, 3 + (i % 17)),
      entries: [say],
    }));
    list(brew, 'subclass')[0].subclassFeatures = names.map((n, i) =>
      featureRef(n, 3 + (i % 17)),
    );
    brew.foundrySubclassFeature = [];
  };
  /** Run once the first batch is written. */
  const afterFirst = (then: () => void) => {
    let writes = 0;
    w.hooks.written = () => void (++writes === 1 && then());
  };
  const last = names.at(-1)!;

  it('leaves alone and names one edited after an earlier write, also for Undo', async () => {
    drops('You drip.');
    await send(FURY);
    drops('You drip on.');
    const c = await compare();
    afterFirst(() => w.edit(last, (d) => setText(d, '<p>Theirs.</p>')));
    const out = await update(FURY, undefined, c);
    reopen();
    expect(out.packs[0].failed.map((f) => f.name)).toEqual([last]);
    expect(text(doc(last))).toBe('<p>Theirs.</p>');
    expect(text(doc(names[28]))).toContain('drip on');
    expect(said((await compare()).differences)).toEqual([
      [last, 'Description', 'both', 'foundry'],
    ]);
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect(text(doc(last))).toBe('<p>Theirs.</p>');
    expect(text(doc(names[28]))).toBe('<p>You drip.</p>');
  });

  it('undone stops at one edited after an earlier write', async () => {
    drops('You drip.');
    await send(FURY);
    drops('You drip on.');
    await update();
    afterFirst(() => w.edit(last, (d) => setText(d, '<p>Theirs.</p>')));
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    reopen();
    expect(text(doc(last))).toBe('<p>Theirs.</p>');
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    expect(await undoUpdate(target(FURY), { evenIfChanged: true }, w.io)).toBe(
      'done',
    );
    expect(text(doc(last))).toBe('<p>You drip.</p>');
  });

  it('keeps an edit made in what an earlier write brought', async () => {
    drops('You drip.');
    await send(FURY);
    drops('You drip on.');
    const c = await compare();
    let reads = 0;
    // The second batch's check comes after the first batch was read back.
    w.hooks.written = () =>
      void (w.hooks.before = () => {
        if (++reads === 2)
          w.edit(names[0], (d) => setText(d, '<p>Theirs.</p>'));
      });
    await update(FURY, undefined, c);
    reopen();
    drops('You drip once more.');
    expect(
      said((await compare()).differences).find((d) => d[0] === names[0]),
    ).toEqual([names[0], 'Description', 'both', 'foundry']);
  });

  it('leaves one out that was deleted in Foundry after an earlier write', async () => {
    drops('You drip.');
    await send(FURY);
    drops('You drip on.');
    const c = await compare();
    afterFirst(() => w.remove(last));
    await update(FURY, undefined, c);
    reopen();
    expect(w.named(last)).toEqual([]);
    expect((await compare()).lost).toEqual([]);
  });
});

describe('what is there to undo', () => {
  it("isn't changed when only the answer to a write was lost", async () => {
    await send(FURY);
    const before = { docs: contents(), ...kept() };
    // Text Foundry's server tidies, and a new feature.
    list(brew, 'subclassFeature')[1].entries = ['Very dark.', { type: 'hr' }];
    list(brew, 'subclassFeature')[2] = {
      ...feature('Taper', 11),
      entries: ['You taper.'],
    };
    (list(brew, 'subclass')[0].subclassFeatures as string[])[2] = featureRef(
      'Taper',
      11,
    );
    const c = await compare();
    w.hooks.written = close;
    await expect(update(FURY, undefined, c)).rejects.toThrow('went away');
    reopen();
    expect(w.named('Taper')).toHaveLength(1);
    // An edit since is one all the same.
    const [key, taper] = [...w.docs].find(([, d]) => d.name === 'Taper')!;
    w.edit('Taper', (d) => setText(d, '<p>Theirs.</p>'));
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('changed');
    w.docs.set(key, taper);
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect({ docs: contents(), ...kept() }).toEqual(before);
  });

  it('is the update before one that wrote nothing', async () => {
    await send(FURY);
    const before = { docs: contents(), ...kept() };
    fileDice(3);
    await update();
    const { at } = (await undoOf(target(FURY)))!;
    // Kept as Foundry's, then refused and put back.
    fileDice(4);
    await update(FURY, () => 'foundry');
    say('Snuff', 'You go very dark.');
    w.refuse.add('Snuff');
    await update();
    reopen();
    expect(await undoOf(target(FURY))).toEqual({ at, edits: null });
    expect(await undoUpdate(target(FURY), {}, w.io)).toBe('done');
    expect({ docs: contents(), ...kept() }).toEqual(before);
  });

  it("isn't a document that was deleted in Foundry while the update ran, should it come back", async () => {
    await send(FURY);
    const [key, wax] = [...w.docs].find(([, d]) => d.name === 'Hot Wax')!;
    fileDice(3);
    say('Snuff', 'You go very dark.');
    const c = await compare();
    let reads = 0;
    w.hooks.before = (action) => {
      if (action === 'read' && ++reads === 2) w.remove('Hot Wax');
    };
    await update(FURY, undefined, c);
    reopen();
    const { lost } = await compare();
    w.docs.set(key, wax);
    await undoUpdate(target(FURY), { evenIfChanged: true }, w.io);
    expect(w.named('Hot Wax')).toHaveLength(1);
    expect(lost).toEqual([]);
  });

  it('is nothing when no update wrote anything', async () => {
    await send(FURY);
    fileDice(3);
    await update(FURY, () => 'foundry');
    expect(await undoOf(target(FURY))).toBeNull();
  });
});

it('a new document left out is offered as new again, not picked', async () => {
  await send(FURY);
  list(brew, 'subclassFeature').push({
    ...feature('Taper', 15),
    entries: ['You taper.'],
  });
  (list(brew, 'subclass')[0].subclassFeatures as string[]).push(
    featureRef('Taper', 15),
  );
  await update(FURY, (d) => (d.heading === 'Taper' ? 'foundry' : 'file'));
  for (const words of ['You taper.', 'You taper off.']) {
    say('Taper', words);
    const c = await compare();
    expect(said(c.differences)).toEqual([
      ['Taper', 'New feature', 'file', 'foundry'],
    ]);
    await update(FURY, undefined, c);
    expect(w.named('Taper')).toEqual([]);
  }
  await update(FURY, () => 'file');
  expect(w.named('Taper')).toHaveLength(1);
  expect(said((await compare()).differences)).toEqual([]);
});

it("reads the site's files for the prepared file too, not only for the one as it was read", async () => {
  const quench: Obj = {
    name: 'Quench',
    source: 'SiteBook',
    level: 1,
    school: 'V',
    time: [{ number: 1, unit: 'action' }],
    range: { type: 'point', distance: { type: 'feet', amount: 30 } },
    components: { v: true },
    duration: [{ type: 'instant' }],
    entries: ['It goes out.'],
  };
  const key = {
    prop: 'subclass',
    name: 'Guild of Fury',
    source: S,
    className: 'Chandler',
    classSource: S,
  };
  const spells = [{ expanded: { 3: ['quench|SiteBook'] } }];
  w.io.intake = async () =>
    ({
      version: 1,
      records: {
        fury: {
          id: 'fury',
          key,
          native: [{ field: 'additionalSpells', value: spells, quote: '' }],
        },
      },
    }) as never;
  w.io.siteFiles = async (asked) => ({
    files: JSON.stringify(asked).includes('quench')
      ? [{ spell: [quench] }]
      : [],
    complete: true,
  });
  await send(FURY);
  const journal = () => JSON.stringify(unstamped(doc('Spell Lists')));
  // Its level is only in the site's file.
  expect(journal()).toContain('"name":"Quench","system":{"level":1');
  const was = journal();
  fileDice(3);
  const c = await compare();
  expect(said(c.differences)).toEqual([['Hot Wax', 'Damage', 'file', 'file']]);
  await update(FURY, undefined, c);
  expect(dice(button())).toBe(3);
  expect(journal()).toBe(was);
});
