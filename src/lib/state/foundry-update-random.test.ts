/**
 * lib/foundry-update.ts and lib/foundry-undo.ts through the fake world, over
 * made-up edits: a file and a GM both change a subclass between updates, some of
 * them of more than one write, with ordinary sends of it and of another that
 * hands out the same item in between.
 *   - An update that takes what's picked at first leaves everything the GM did,
 *     brings the rest up to the file, and leaves nothing to write.
 *   - Undo right after an update gives back the world, the copies and the log
 *     line, whatever was picked and wherever it stopped.
 *   - Whatever stops where, each document and each edit of the GM's is in
 *     Foundry or in the undo file until they take it out, pick the file's or
 *     send the entry again.
 *
 * FUZZ_WORLDS sets how many worlds, FUZZ_SEED where it starts.
 */
import { expect, it, vi } from 'vitest';
import type { Pick } from '../engine/foundry/doc-merge.ts';
import { unstamped } from '../engine/foundry/entry-merge.ts';
import { inEffect } from '../engine/foundry/entry-undo.ts';
import type { Obj } from '../util.ts';
import { disk, readableWorld, resetDisk } from './fake-world.ts';

vi.mock(
  '#lib/api/index.ts',
  async () => (await import('./fake-world.ts')).fakeApi,
);

const { sendBook, sendTicked } = await import('../foundry-send.ts');
const { compareEntry } = await import('../foundry-compare.ts');
const { undoUpdate } = await import('../foundry-undo.ts');
const { updateEntry } = await import('../foundry-update.ts');

const WORLDS = Number(process.env.FUZZ_WORLDS ?? 12);
const SEED = Number(process.env.FUZZ_SEED ?? 1);
const ROUNDS = 5;
const S = 'TestBook';
const WORLD = { key: 'greyhollow', name: 'Greyhollow' };

/** The same numbers every run (mulberry32). */
function randomFrom(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    below,
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]): T => list[below(list.length)],
  };
}

interface Button {
  name: string;
  dice: number;
  range: string;
}
interface Feature {
  name: string;
  level: number;
  text: string;
  buttons: Button[];
}

/** Enough features for a second write, all of whose text changes at once. */
const FILLERS = 26;

const calm = (item: string): Obj[] => [
  {
    ...rowOf('Calm'),
    name: 'Trim',
    level: 3,
    entries: ['You trim.'],
    subEntities: gear(item),
  },
];
const gear = (text: string) => ({
  item: [
    { name: 'Tallow', source: S, type: 'G', rarity: 'none', entries: [text] },
  ],
});
const rowOf = (subclass: string) => ({
  source: S,
  className: 'Chandler',
  classSource: S,
  subclassShortName: subclass,
  subclassSource: S,
});
/** `item`: the text of an item both subclasses hand out. */
const book = (features: Feature[], item: string): Obj => {
  const subclass = (short: string, all: { name: string; level: number }[]) => ({
    name: `Guild of ${short}`,
    shortName: short,
    source: S,
    className: 'Chandler',
    classSource: S,
    subclassFeatures: all.map(
      (f) => `${f.name}|Chandler|${S}|${short}|${S}|${f.level}`,
    ),
  });
  const trim = calm(item);
  return {
    _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
    subclass: [
      subclass('Fury', features),
      subclass('Calm', trim as { name: string; level: number }[]),
    ],
    subclassFeature: [
      ...features.map(({ name, level, text }) => ({
        ...rowOf('Fury'),
        name,
        level,
        entries: [text],
      })),
      ...trim.map(({ subEntities: _, ...f }) => f),
    ],
    foundrySubclassFeature: [
      ...features.map(({ name, level, buttons }, i) => ({
        ...rowOf('Fury'),
        name,
        level,
        activities: buttons.map((b) => ({
          type: 'save',
          name: b.name,
          damage: {
            parts: [{ number: b.dice, denomination: 6, types: ['fire'] }],
          },
          range: { value: b.range, units: 'ft' },
        })),
        ...(i === 0 && { subEntities: gear(item) }),
      })),
      ...trim.map(({ entries: _, ...f }) => f),
    ],
  };
};

const system = (d: Obj) => d.system as Obj;
const activities = (d: Obj) => system(d).activities as Record<string, Obj>;
const buttonsOf = (d: Obj) =>
  Object.fromEntries(
    Object.values(activities(d)).map((a) => [String(a.name), a]),
  );
const rangeOf = (a: Obj) => (a.range as Obj).value;
const diceOf = (a: Obj) => ((a.damage as Obj).parts as Obj[])[0].number;
const textOf = (d: Obj) => String((system(d).description as Obj).value);

/** What a GM did: the values they set, by document and field, and what they took out. */
interface Theirs {
  texts: Map<string, string>;
  ranges: Map<string, string>;
  sorts: Map<string, number>;
  deleted: Set<string>;
}

async function oneWorld(seed: number): Promise<void> {
  const random = randomFrom(seed);
  let count = 0;
  const fresh = (what: string) => `${what} ${++count}`;
  const newButton = (): Button => ({
    name: fresh('Button'),
    dice: 1 + random.below(4),
    range: String(random.below(9)),
  });
  const newFeature = (buttons = random.below(3)): Feature => ({
    name: fresh('Feature'),
    level: 3 + (count % 17),
    text: fresh('Text'),
    buttons: Array.from({ length: buttons }, newButton),
  });

  const features = [newFeature(), newFeature(), newFeature()];
  const fillers =
    seed % 10 === 3 ? Array.from({ length: FILLERS }, () => newFeature(0)) : [];
  let item = fresh('Item');
  const all = () => [...features, ...fillers];
  resetDisk();
  const w = readableWorld(book(all(), item));
  const saved = () => void (w.file.brew = book(all(), item));
  const { rows } = sendBook(w.file.brew, []);
  const [fury, calmly] = ['Fury', 'Calm'].map(
    (n) => rows.find((r) => r.name.startsWith(`Guild of ${n}`))!.id,
  );
  const target = { file: 'f', clientId: 'c', world: WORLD, row: fury };

  const gm: Theirs = {
    texts: new Map(),
    ranges: new Map(),
    sorts: new Map(),
    deleted: new Set(),
  };
  const maps = [gm.texts, gm.ranges, gm.sorts];
  /** Nothing of a document's is the GM's any more. */
  const forget = (name: string): void => {
    for (const map of maps)
      for (const key of [...map.keys()])
        if (key.split('|')[0] === name) map.delete(key);
    for (const key of [...gm.deleted])
      if (key.split('|')[0] === name) gm.deleted.delete(key);
  };
  const isTheirs = (d: Obj) =>
    d.name === 'Tallow' || /^Feature/.test(String(d.name));
  const there = () => [...w.docs.values()].filter(isTheirs);
  /**
   * Something of the file's reads as the GM's to keep, until the next send:
   * picked so, or written by something that stopped before its copies were saved.
   */
  let unsure = false;
  /** The documents that have to be somewhere. */
  const owed = new Set<string>();

  async function sendAll(row: string): Promise<void> {
    await sendTicked(
      {
        file: 'f',
        clientId: 'c',
        clear: false,
        world: WORLD,
        ticked: new Set([row]),
      },
      w.io,
    );
    // It writes the file's version over whatever is there.
    forget('Tallow');
    if (row !== fury) return;
    for (const f of all()) forget(f.name);
    unsure = false;
  }

  /** One button taken out and another put in reads as a new name, so each feature gets or loses some, not both. */
  const gets = new Map<string, boolean>();
  function editFile(): void {
    const feature = random.pick(features);
    const { buttons } = feature;
    const may = (get: boolean) =>
      gets
        .set(feature.name, gets.get(feature.name) ?? get)
        .get(feature.name) === get;
    const edits = [
      () => (feature.text = fresh('Text')),
      () => (item = fresh('Item')),
      () => fillers.forEach((f) => (f.text = fresh('Text'))),
      () =>
        may(true) &&
        buttons.splice(random.below(buttons.length + 1), 0, newButton()),
      () =>
        buttons.length &&
        may(false) &&
        buttons.splice(random.below(buttons.length), 1),
      () => buttons.length && (random.pick(buttons).dice = 1 + random.below(9)),
      () =>
        buttons.length &&
        (random.pick(buttons).range = String(random.below(9))),
      () => buttons.reverse(),
      () => features.splice(random.below(features.length + 1), 0, newFeature()),
      () =>
        features.length > 1 && features.splice(features.indexOf(feature), 1),
    ];
    random.pick(edits)();
    saved();
  }

  function editWorld(): void {
    if (!there().length) return;
    const name = String(random.pick(there()).name);
    const at = (w.named(name)[0].system as Obj).activities;
    const buttons = at ? Object.keys(buttonsOf(w.named(name)[0])) : [];
    const button = buttons.length ? random.pick(buttons) : undefined;
    const edits = [
      () => {
        const text = `<p>${fresh('Theirs')}.</p>`;
        gm.texts.set(name, text);
        w.edit(name, (d) => void ((system(d).description as Obj).value = text));
      },
      () => {
        const sort = 100_000 + ++count;
        gm.sorts.set(name, sort);
        w.edit(name, (d) => Object.assign(d, { sort }));
      },
      () => {
        if (!button) return;
        const range = String(200_000 + ++count);
        gm.ranges.set(`${name}|${button}`, range);
        w.edit(
          name,
          (d) => void ((buttonsOf(d)[button].range as Obj).value = range),
        );
      },
      () => {
        if (!button) return;
        w.edit(
          name,
          (d) => void delete activities(d)[String(buttonsOf(d)[button]._id)],
        );
        gm.ranges.delete(`${name}|${button}`);
        gm.deleted.add(`${name}|${button}`);
      },
      () => {
        w.remove(name);
        forget(name);
        gm.deleted.add(name);
        owed.delete(name);
      },
    ];
    random.pick(edits)();
  }

  const state = () =>
    structuredClone({
      docs: Object.fromEntries([...w.docs].map(([k, d]) => [k, unstamped(d)])),
      copies: disk.copies,
      row: disk.log.worlds[WORLD.key].rows[fury],
      at: disk.log.worlds[WORLD.key].at,
    });
  const undoNow = () => inEffect(Object.values(disk.undo)[0] ?? null);

  /** Nothing of theirs is in neither Foundry nor the undo file. */
  function nothingGone(): void {
    const undo = undoNow();
    const held = [
      ...Object.values(undo?.before ?? {}),
      ...Object.values(undo?.lost ?? {}).map((l) => l.doc),
    ].filter((d) => d !== null);
    const names = new Set(held.map((d) => d.name));
    for (const d of there()) owed.add(String(d.name));
    const text = JSON.stringify([[...w.docs.values()], held]);
    for (const name of owed)
      expect([name, names.has(name) || w.named(name).length > 0]).toEqual([
        name,
        true,
      ]);
    for (const map of maps)
      for (const [key, value] of map)
        expect([key, text.includes(String(value))]).toEqual([key, true]);
  }

  /** The GM's edits hold, and the rest is the file's. */
  function isMerged(lost: string[]): void {
    for (const [name, text] of gm.texts)
      if (!lost.includes(name)) expect(textOf(w.named(name)[0])).toBe(text);
    for (const [name, sort] of gm.sorts)
      if (!lost.includes(name)) expect(w.named(name)[0].sort).toBe(sort);
    for (const [key, range] of gm.ranges) {
      const [name, button] = key.split('|');
      if (!lost.includes(name))
        expect(rangeOf(buttonsOf(w.named(name)[0])[button])).toBe(range);
    }
    for (const name of gm.deleted)
      if (!name.includes('|')) expect(w.named(name)).toEqual([]);
    if (![...lost, ...gm.deleted, ...gm.texts.keys()].includes('Tallow'))
      expect(textOf(w.named('Tallow')[0])).toBe(`<p>${item}</p>`);
    for (const f of all()) {
      if (gm.deleted.has(f.name) || lost.includes(f.name)) continue;
      const [doc] = w.named(f.name);
      if (!gm.texts.has(f.name)) expect(textOf(doc)).toBe(`<p>${f.text}</p>`);
      const has = buttonsOf(doc);
      const theirs = [...gm.ranges.keys()]
        .filter((k) => k.startsWith(`${f.name}|`))
        .map((k) => k.split('|')[1]);
      const ours = f.buttons.filter(
        (b) => !gm.deleted.has(`${f.name}|${b.name}`),
      );
      expect(new Set(Object.keys(has))).toEqual(
        new Set([...ours.map((b) => b.name), ...theirs]),
      );
      for (const b of ours) {
        expect(diceOf(has[b.name])).toBe(b.dice);
        if (!gm.ranges.has(`${f.name}|${b.name}`))
          expect(rangeOf(has[b.name])).toBe(b.range);
      }
    }
  }

  /** Foundry refuses a document, or goes away somewhere. */
  function goWrong(): void {
    if (random.chance(0.4) && there().length) {
      const name = String(random.pick(there()).name);
      w.refuse.add(name);
      if (random.chance(0.5)) w.lost.add(name);
    }
    const close = (after: number) => {
      let left = after;
      return () => void (left-- === 0 && (w.state.closed = true));
    };
    const where = random.pick(['before', 'deleted', 'written', '']);
    if (where)
      Object.assign(w.hooks, {
        [where]: close(random.below(where === 'before' ? 9 : 3)),
      });
  }
  function comeBack(): void {
    w.refuse.clear();
    w.lost.clear();
    w.state.closed = false;
    const no = () => undefined;
    Object.assign(w.hooks, { before: no, deleted: no, written: no });
  }

  /** An update that goes wrong, with other picks at times. True when it wrote. */
  async function tryUpdate(anyPick: boolean): Promise<boolean> {
    const c = await compareEntry(target, w.io);
    const was = undoNow()?.at;
    const picks = Object.fromEntries(
      c.differences.map((d) => [
        d.id,
        anyPick || !d.pick ? random.pick<Pick>(['file', 'foundry']) : d.pick,
      ]),
    );
    goWrong();
    await updateEntry(c, picks, w.io).catch(() => undefined);
    comeBack();
    // Picked away, so only this undo has them.
    return undoNow()?.at !== was;
  }

  /** Undo, after which the documents that update made may be gone. */
  async function takeBack(): Promise<string> {
    const { wrote, before } = undoNow()!;
    const made = Object.keys(wrote)
      .filter((key) => !before[key])
      .flatMap((key) =>
        [...w.docs]
          .filter(([k]) => k.endsWith(`/${key.split('|')[1]}`))
          .map(([, d]) => String(d.name)),
      );
    const said = await undoUpdate(target, {}, w.io).catch((e: Error) =>
      String(e),
    );
    for (const name of made) if (!w.named(name).length) owed.delete(name);
    return said;
  }

  /** The GM goes on while it runs, but for the moment between a write and the read after it. */
  async function updateMeanwhile(): Promise<void> {
    const c = await compareEntry(target, w.io);
    let landing = false;
    w.hooks.written = () => void (landing = true);
    w.hooks.before = (action) => {
      if (action === 'read' && !landing && random.chance(0.4)) editWorld();
      if (action === 'read') landing = false;
    };
    await updateEntry(c, defaults(c), w.io);
    comeBack();
  }
  const defaults = (c: Awaited<ReturnType<typeof compareEntry>>) =>
    Object.fromEntries(
      c.differences.map((d) => [d.id, d.pick ?? ('foundry' as Pick)]),
    );

  await sendAll(calmly);
  await sendAll(fury);
  for (let round = 0; round < ROUNDS; round++) {
    for (let n = random.below(4); n > 0; n--) editFile();
    for (let n = random.below(4); n > 0; n--) editWorld();
    if (random.chance(0.2)) await sendAll(random.pick([fury, calmly]));
    nothingGone();
    if (random.chance(0.4)) {
      const before = state();
      const { lost } = await compareEntry(target, w.io);
      if (await tryUpdate(true)) {
        expect(await takeBack()).toBe('done');
        if (!lost.length) expect(state()).toEqual(before);
        else for (const l of lost) expect(w.named(l.name)).toHaveLength(1);
      } else unsure = true;
      nothingGone();
    }
    if (random.chance(0.4)) {
      if (await tryUpdate(false)) unsure = true;
      nothingGone();
    }
    if (random.chance(0.3)) {
      await updateMeanwhile();
      nothingGone();
    }
    if (random.chance(0.3) && undoNow()) {
      // One that stops, and is tried again, or not.
      goWrong();
      if ((await takeBack()) !== 'changed') unsure = true;
      comeBack();
      nothingGone();
    }
    const c = await compareEntry(target, w.io);
    const lost = c.lost.map((l) => l.name);
    const sure = !unsure && !c.differences.some((d) => !d.pick);
    expect('changed' in (await updateEntry(c, defaults(c), w.io))).toBe(false);
    if (sure) isMerged(lost);
    nothingGone();
    const left = await compareEntry(target, w.io);
    expect(left.differences.filter((d) => d.pick !== 'foundry')).toEqual([]);
    if (random.chance(0.3) && undoNow()) {
      const said = await takeBack();
      // What the GM took out of what that update made is new again.
      if (said === 'done' && [...gm.deleted].some((d) => d.includes('|')))
        unsure = true;
      nothingGone();
    }
  }
}

it(
  'nothing a GM made or changed is ever lost, and the rest follows the file',
  async () => {
    for (let i = 0; i < WORLDS; i++)
      await oneWorld(SEED + i).catch((e: Error) => {
        e.message = `World ${SEED + i}: ${e.message}`;
        throw e;
      });
  },
  10_000 + WORLDS * 1_000,
);
