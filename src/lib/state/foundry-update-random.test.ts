/**
 * lib/foundry-update.ts through the fake world, over made-up edits: a file and a
 * GM both change a subclass between updates. An update that takes what's picked
 * at first leaves everything the GM did, brings the rest up to the file, and
 * leaves nothing to write. Undo gives back the world, the copies and the log
 * line as they were, whatever was picked and also when Foundry refused some of
 * it or went away.
 *
 * FUZZ_WORLDS sets how many worlds, FUZZ_SEED where it starts.
 */
import { expect, it, vi } from 'vitest';
import type { Pick } from '../engine/foundry/doc-merge.ts';
import { unstamped } from '../engine/foundry/entry-merge.ts';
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

const WORLDS = Number(process.env.FUZZ_WORLDS ?? 25);
const SEED = Number(process.env.FUZZ_SEED ?? 1);
const ROUNDS = 3;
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

const of = {
  source: S,
  className: 'Chandler',
  classSource: S,
  subclassShortName: 'Fury',
  subclassSource: S,
};
const book = (features: Feature[]): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
  subclass: [
    {
      name: 'Guild of Fury',
      shortName: 'Fury',
      source: S,
      className: 'Chandler',
      classSource: S,
      subclassFeatures: features.map(
        (f) => `${f.name}|Chandler|${S}|Fury|${S}|${f.level}`,
      ),
    },
  ],
  subclassFeature: features.map(({ name, level, text }) => ({
    ...of,
    name,
    level,
    entries: [text],
  })),
  foundrySubclassFeature: features.map(({ name, level, buttons }) => ({
    ...of,
    name,
    level,
    activities: buttons.map((b) => ({
      type: 'save',
      name: b.name,
      damage: { parts: [{ number: b.dice, denomination: 6, types: ['fire'] }] },
      range: { value: b.range, units: 'ft' },
    })),
  })),
});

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
  const newFeature = (): Feature => ({
    name: fresh('Feature'),
    level: 3 + (count % 17),
    text: fresh('Text'),
    buttons: Array.from({ length: random.below(3) }, newButton),
  });

  const features = [newFeature(), newFeature(), newFeature()];
  resetDisk();
  const w = readableWorld(book(features));
  const { rows } = sendBook(w.file.brew, []);
  const target = { file: 'f', clientId: 'c', world: WORLD, row: rows[0].id };
  await sendTicked(
    {
      file: 'f',
      clientId: 'c',
      clear: false,
      world: WORLD,
      ticked: new Set([target.row]),
    },
    w.io,
  );

  const gm: Theirs = {
    texts: new Map(),
    ranges: new Map(),
    sorts: new Map(),
    deleted: new Set(),
  };
  const there = () => [...w.docs.values()].filter((d) => d.type === 'feat');

  /** One button taken out and another put in reads as a new name, so each feature gets or loses some in a round, not both. */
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
    w.file.brew = book(features);
  }

  function editWorld(): void {
    if (!there().length) return;
    const name = String(random.pick(there()).name);
    const buttons = Object.keys(buttonsOf(w.named(name)[0]));
    const button = buttons.length ? random.pick(buttons) : undefined;
    const edits = [
      () =>
        w.edit(
          name,
          (d) =>
            void ((system(d).description as Obj).value = gm.texts
              .set(name, `<p>${fresh('Theirs')}</p>`)
              .get(name)!),
        ),
      () =>
        w.edit(name, (d) =>
          Object.assign(d, { sort: gm.sorts.set(name, ++count).get(name) }),
        ),
      () =>
        button &&
        w.edit(
          name,
          (d) =>
            void ((buttonsOf(d)[button].range as Obj).value = gm.ranges
              .set(`${name}|${button}`, String(1000 + ++count))
              .get(`${name}|${button}`)!),
        ),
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
        gm.deleted.add(name);
        for (const map of [gm.texts, gm.ranges, gm.sorts])
          for (const key of [...map.keys()])
            if (key.split('|')[0] === name) map.delete(key);
      },
    ];
    random.pick(edits)();
  }

  const state = () =>
    structuredClone({
      docs: Object.fromEntries([...w.docs].map(([k, d]) => [k, unstamped(d)])),
      copies: disk.copies,
      row: disk.log.worlds[WORLD.key].rows[target.row],
      at: disk.log.worlds[WORLD.key].at,
    });

  /** The GM's edits hold, and the rest is the file's. */
  function isMerged(): void {
    for (const [name, text] of gm.texts)
      expect(textOf(w.named(name)[0])).toBe(text);
    for (const [name, sort] of gm.sorts)
      expect(w.named(name)[0].sort).toBe(sort);
    for (const [key, range] of gm.ranges)
      expect(
        rangeOf(buttonsOf(w.named(key.split('|')[0])[0])[key.split('|')[1]]),
      ).toBe(range);
    for (const name of gm.deleted)
      if (!name.includes('|')) expect(w.named(name)).toEqual([]);
    for (const f of features) {
      if (gm.deleted.has(f.name)) continue;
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

  /** An update that goes wrong, or takes other picks, and is undone. */
  async function tryAndUndo(): Promise<void> {
    const c = await compareEntry(target, w.io);
    const before = state();
    const undoBefore = JSON.stringify(disk.undo);
    const picks = Object.fromEntries(
      c.differences.map((d) => [d.id, random.pick<Pick>(['file', 'foundry'])]),
    );
    const refused =
      random.chance(0.4) && there().length
        ? String(random.pick(there()).name)
        : undefined;
    const goes = random.chance(0.4) ? 1 + random.below(5) : Infinity;
    let asked = 0;
    if (refused) w.refuse.add(refused);
    if (refused && random.chance(0.5)) w.lost.add(refused);
    w.hooks.before = () => void (++asked >= goes && (w.state.closed = true));
    const got = await updateEntry(c, picks, w.io).catch((e: Error) => e);
    if (!(got instanceof Error)) expect('changed' in got).toBe(false);
    w.refuse.clear();
    w.lost.clear();
    w.hooks.before = () => undefined;
    w.state.closed = false;
    if (JSON.stringify(disk.undo) !== undoBefore) {
      const did = await undoUpdate(target, {}, w.io);
      // Refused, not put back, and never read back: the GM may as well have deleted it since.
      if (did === 'changed') {
        expect(refused && asked >= goes).toBe(true);
        expect(await undoUpdate(target, { evenIfChanged: true }, w.io)).toBe(
          'done',
        );
      }
    }
    expect(state()).toEqual(before);
  }

  for (let round = 0; round < ROUNDS; round++) {
    gets.clear();
    for (let n = random.below(4); n > 0; n--) editFile();
    for (let n = random.below(4); n > 0; n--) editWorld();
    if (random.chance(0.6)) await tryAndUndo();
    const before = state();
    const got = await updateEntry(await compareEntry(target, w.io), {}, w.io);
    expect('changed' in got).toBe(false);
    isMerged();
    const left = await compareEntry(target, w.io);
    expect(left.differences.filter((d) => d.pick !== 'foundry')).toEqual([]);
    if (round < ROUNDS - 1) continue;
    expect(await undoUpdate(target, {}, w.io)).toBe('done');
    expect(state()).toEqual(before);
  }
}

it(
  'an update keeps what the GM did and brings the rest up to the file, and Undo gives it all back',
  async () => {
    for (let i = 0; i < WORLDS; i++)
      await oneWorld(SEED + i).catch((e: Error) => {
        e.message = `World ${SEED + i}: ${e.message}`;
        throw e;
      });
  },
  10_000 + WORLDS * 1_000,
);
