/**
 * engine/foundry/doc-merge.ts over made-up documents: several updates in a
 * row, with anything a file, its gear's compendium and a GM may do in between.
 * An update that takes what's picked at first leaves everything the GM did, and
 * where they did nothing it makes Foundry's what the file has.
 *
 * FUZZ_DOCS sets how many documents, FUZZ_SEED where it starts.
 */
import { describe, expect, it } from 'vitest';
import { isObj, type Obj } from '../../util.ts';
import {
  compareDoc,
  takeUnits,
  type Difference,
  type Versions,
} from '../foundry/doc-merge.ts';
import { partsIn, type DocPart } from '../foundry/doc-parts.ts';
import { valueAt } from '../foundry/doc-units.ts';

const DOCS = Number(process.env.FUZZ_DOCS ?? 200);
const SEED = Number(process.env.FUZZ_SEED ?? 1);
const ROUNDS = 3;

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
type Random = ReturnType<typeof randomFrom>;

type Step = { kind: DocPart['kind']; id: string };
/** A part or a value in a document, whatever its place in a list. */
const keyOf = (part: Step[], path = '') =>
  [...part.map((s) => `${s.kind}:${s.id}`), path].join('|');

interface Found {
  part: Step[];
  data: Obj;
  holder: Obj;
}
/** Every part, those in items too. */
const everyPart = (doc: Obj, above: Step[] = []): Found[] =>
  partsIn(doc).flatMap((p) => {
    const part = [...above, { kind: p.kind, id: p.id }];
    const own = { part, data: p.data, holder: doc };
    return p.kind === 'items' ? [own, ...everyPart(p.data, part)] : [own];
  });
const partAt = (doc: Obj, part: Step[]): Obj | undefined =>
  part.length
    ? everyPart(doc).find((f) => keyOf(f.part) === keyOf(part))?.data
    : doc;

const HELD = new Set(['system.activities', 'effects', 'items']);
/** The values of a part, lists whole, without its own parts and its id. */
function values(data: Obj, holds: boolean, path = ''): [string, unknown][] {
  return Object.entries(data).flatMap(([k, v]) => {
    const at = path ? `${path}.${k}` : k;
    if (at === '_id' || k === '_stats' || (holds && HELD.has(at))) return [];
    return isObj(v) ? values(v, holds, at) : [[at, v] as [string, unknown]];
  });
}
const holdsParts = (part: Step[]) =>
  !part.length || part.at(-1)!.kind === 'items';
/** Every value of a document, by its part and path. */
const everyValue = (doc: Obj): Map<string, string> =>
  new Map(
    [{ part: [] as Step[], data: doc }, ...everyPart(doc)].flatMap((f) =>
      values(f.data, holdsParts(f.part)).map(
        ([path, v]) =>
          [keyOf(f.part, path), JSON.stringify(v ?? '')] as [string, string],
      ),
    ),
  );

/** What a document holds, whatever ids its parts have and in whatever order. */
const holds = (doc: Obj, whole = true): string =>
  JSON.stringify([
    values(doc, whole)
      .filter(([, v]) => (v ?? '') !== '')
      .map((entry) => JSON.stringify(entry))
      .sort(),
    partsIn(doc)
      .map((p) => `${p.kind} ${holds(p.data, p.kind === 'items')}`)
      .sort(),
  ]);

// --- Making documents ----------------------------------------------------------

const NAMES = ['Bite', 'Claw', 'Trip', 'Glow', ''];
const ITEMS = ['Fang', 'Dagger', 'Shell'];

class Maker {
  private made = 0;
  constructor(readonly random: Random) {}
  id(): string {
    this.made++;
    return `made${String(this.made).padStart(12, '0')}`;
  }
  activity(name = this.random.pick(NAMES)): Obj {
    return {
      _id: this.id(),
      type: this.random.pick(['attack', 'save']),
      name,
      range: { value: String(this.random.below(9)), units: 'ft' },
      damage: {
        parts: [{ number: 1 + this.random.below(3), denomination: 6 }],
      },
      effects: [],
    };
  }
  effect(name = this.random.pick(NAMES)): Obj {
    return {
      _id: this.id(),
      type: 'base',
      name,
      transfer: true,
      system: {
        changes: [
          {
            key: 'system.attributes.ac.bonus',
            type: 'add',
            value: String(this.random.below(5)),
          },
        ],
      },
    };
  }
  item(name = this.random.pick(ITEMS)): Obj {
    const item: Obj = {
      _id: this.id(),
      name,
      type: this.random.pick(['weapon', 'feat']),
      system: { weight: { value: this.random.below(9) }, activities: {} },
      effects: [],
    };
    if (this.random.chance(0.4))
      item._stats = { compendiumSource: `Compendium.reef.gear.Item.${name}` };
    for (let n = this.random.below(3); n > 0; n--)
      this.random.chance(0.6)
        ? addActivity(item, this.activity())
        : (item.effects as Obj[]).push(this.effect());
    return item;
  }
  document(): Obj {
    if (this.random.chance(0.4))
      return { ...this.item(), _id: 'randomdocument01', _stats: {} };
    return {
      _id: 'randomdocument01',
      name: 'Lamp Crab',
      type: 'npc',
      system: { armor: 12 },
      effects: this.random.chance(0.4) ? [this.effect()] : [],
      items: Array.from({ length: 1 + this.random.below(3) }, () =>
        this.item(),
      ),
    };
  }
}
const activitiesOf = (item: Obj) => (item.system as Obj).activities as Obj;
const addActivity = (item: Obj, a: Obj) =>
  (activitiesOf(item)[String(a._id)] = a);

/** What one side did: the parts it added and the values it set, by key. */
interface Work {
  parts: Set<string>;
  values: Map<string, string>;
}
const noWork = (): Work => ({ parts: new Set(), values: new Map() });

/** Change `doc` in place as someone might, and note it. */
function edit(doc: Obj, make: Maker, work: Work): void {
  const { random } = make;
  const items = [
    { part: [] as Step[], data: doc },
    ...everyPart(doc).filter((f) => f.part.at(-1)!.kind === 'items'),
  ];
  const parts = everyPart(doc);
  const note = (found: { part: Step[] }, path: string) => {
    const value = valueAt(partAt(doc, found.part), path);
    work.values.set(keyOf(found.part, path), JSON.stringify(value ?? ''));
  };
  const add = (
    holder: { part: Step[]; data: Obj },
    kind: Step['kind'],
    data: Obj,
  ) => {
    if (kind === 'activities') {
      if (!isObj((holder.data.system as Obj).activities)) return;
      addActivity(holder.data, data);
    } else {
      const list = holder.data[kind];
      if (!Array.isArray(list)) return;
      list.push(data);
    }
    work.parts.add(keyOf([...holder.part, { kind, id: String(data._id) }]));
  };
  switch (random.below(8)) {
    case 0:
    case 1:
    case 2: {
      const found = random.pick([...items, ...parts]);
      const all = values(found.data, holdsParts(found.part)).filter(
        ([path, v]) => path !== 'type' && !path.endsWith('effects') && v !== '',
      );
      if (!all.length) return;
      const [path, was] = random.pick(all);
      const at = path.split('.');
      const last = at.pop()!;
      const into = at.reduce<Obj>((o, k) => o[k] as Obj, found.data);
      if (path === 'name') into[last] = random.pick([...NAMES, 'Sting']);
      else if (path.endsWith('parts'))
        into[last] = [
          { number: 1 + random.below(5), denomination: 8 },
          ...(random.chance(0.5)
            ? [{ number: 1, denomination: 4, scaling: { number: 1 } }]
            : []),
        ];
      else if (path.endsWith('changes'))
        into[last] = [
          {
            key: 'system.attributes.ac.bonus',
            type: 'add',
            value: String(random.below(9)),
            priority: random.below(3),
          },
        ];
      else if (typeof was === 'number') into[last] = random.below(30);
      else if (typeof was === 'boolean') into[last] = !was;
      else into[last] = String(random.below(60));
      return note(found, path);
    }
    case 3:
      return add(random.pick(items), 'activities', make.activity());
    case 4:
      return add(random.pick(items), 'effects', make.effect());
    case 5: {
      // A copy by the same name, changed or not.
      if (!parts.length) return;
      const found = random.pick(parts);
      const copy = structuredClone(found.data);
      copy._id = make.id();
      if (random.chance(0.6) && isObj(copy.range)) copy.range.value = '77';
      const holder = items.find((i) => i.data === found.holder)!;
      add(holder, found.part.at(-1)!.kind, copy);
      if (random.chance(0.3)) remove(found);
      return;
    }
    case 6:
      if (parts.length) remove(random.pick(parts));
      return;
    case 7: {
      if (!Array.isArray(doc.items)) return;
      if (random.chance(0.5)) add(items[0], 'items', make.item());
      else {
        const all = parts.filter((p) => p.part.at(-1)!.kind === 'items');
        if (all.length) remove(random.pick(all));
      }
    }
  }
  function remove({ part, holder }: Found): void {
    const { kind, id } = part.at(-1)!;
    if (kind === 'activities') delete activitiesOf(holder)[id];
    else holder[kind] = (holder[kind] as Obj[]).filter((p) => p._id !== id);
  }
}

/**
 * Newer gear: the item one of the file's is copied from gained a part, mostly
 * named like one a GM put on the copy, or weighs something else. `sent` is the
 * last send when that's looked up again too.
 */
function renewGear(
  file: Obj,
  sent: Obj | null,
  foundry: Obj,
  gm: Work,
  make: Maker,
): void {
  const { random } = make;
  const itemsIn = (doc: Obj | null) =>
    doc ? everyPart(doc).filter((f) => f.part[0].kind === 'items') : [];
  const gear = itemsIn(file).filter(
    ({ data }) => (data._stats as Obj | undefined)?.compendiumSource,
  );
  if (!gear.length) return;
  const own = itemsIn(foundry).filter(
    ({ part, holder }) =>
      part.at(-1)!.kind === 'activities' &&
      gm.parts.has(keyOf(part)) &&
      gear.some(({ data }) => data._id === holder._id),
  );
  const like = own.length && random.chance(0.8) ? random.pick(own) : undefined;
  const { _id } = like?.holder ?? random.pick(gear).data;
  const added = make.activity();
  if (like)
    Object.assign(added, { type: like.data.type, name: like.data.name });
  const weight = !like && random.chance(0.5) && { value: random.below(30) };
  for (const { data } of [...itemsIn(file), ...itemsIn(sent)]) {
    if (data._id !== _id) continue;
    if (weight) (data.system as Obj).weight = { ...weight };
    else addActivity(data, structuredClone(added));
  }
}

/**
 * A part of one name on both sides: each adds one, or a GM makes one again that
 * they deleted, at times just as it was.
 */
function sameName(file: Obj, foundry: Obj, gm: Work, make: Maker): void {
  const { random } = make;
  const itemsIn = (doc: Obj) =>
    [{ part: [] as Step[], data: doc }, ...everyPart(doc)].filter(
      ({ data }) => isObj(data.system) && isObj(data.system.activities),
    );
  const shared = itemsIn(foundry).flatMap(({ part, data }) => {
    const ours = itemsIn(file).find((i) => i.data._id === data._id);
    return ours ? [{ part, theirs: data, ours: ours.data }] : [];
  });
  if (!shared.length) return;
  const { part, theirs, ours } = random.pick(shared);
  const made = make.activity();
  const there = Object.values(activitiesOf(theirs)) as Obj[];
  if (there.length && random.chance(0.5)) {
    const old = random.pick(there);
    delete activitiesOf(theirs)[String(old._id)];
    Object.assign(made, { type: old.type, name: old.name });
    if (random.chance(0.4)) Object.assign(made, { ...old, _id: made._id });
  } else {
    const { type, name } = made;
    addActivity(ours, { ...make.activity(), type, name });
  }
  addActivity(theirs, made);
  gm.parts.add(keyOf([...part, { kind: 'activities', id: String(made._id) }]));
}

/** A build gives ids by place, so one added or removed moves the others'. */
function byPlace(file: Obj): Obj {
  const out = structuredClone(file);
  const at = (n: number, kind: string) =>
    `${kind}${String(n).padStart(16 - kind.length, '0')}`;
  const number = (doc: Obj) => {
    (doc.effects as Obj[])?.forEach((e, n) => (e._id = at(n, 'effect')));
    const system = doc.system as Obj;
    if (isObj(system.activities))
      system.activities = Object.fromEntries(
        Object.values(system.activities).map((a, n) => {
          const id = at(n, 'activity');
          return [id, { ...(a as Obj), _id: id }];
        }),
      );
    for (const i of (doc.items as Obj[]) ?? []) number(i);
  };
  number(out);
  return out;
}

// --- What has to hold ----------------------------------------------------------

/** Throws with what an update did wrong. `idle`: the GM never did anything. */
function checkUpdate(v: Versions, gm: Work, idle: boolean): Versions {
  const { differences, file } = compareDoc('doc|1', 'Doc', v);
  const before = v.foundry!;
  const picked = differences.filter((d) => d.pick === 'file');
  const now = takeUnits(before, file!, picked);
  const fail = (what: string, about: unknown): never => {
    throw new Error(`${what}: ${JSON.stringify(about)}`);
  };

  if (idle) {
    if (picked.length < differences.length)
      fail("didn't pick the file's change", differences);
    if (holds(now) !== holds(v.file!))
      fail("didn't bring all of the file", [holds(now), holds(v.file!)]);
  }

  const had = everyValue(before);
  const has = everyValue(now);
  const went = v.sent ? everyValue(v.sent) : new Map<string, string>();
  const kept = everyValue((v.stored ?? v.sent)!);
  const nowParts = new Set(everyPart(now).map((f) => keyOf(f.part)));

  // The GM's parts are there, and the values that are only theirs.
  for (const { part } of everyPart(before)) {
    const key = keyOf(part);
    if (!gm.parts.has(key) || nowParts.has(key)) continue;
    const alone = picked.some((d) => keyOf(d.part) === key);
    fail(`lost a GM's part${alone ? '' : ' with what held it'}`, key);
  }
  for (const [key, value] of had) {
    const part = key.split('|').slice(0, -1);
    // In a part of theirs nothing changes, whatever the file has.
    const inTheirs = part.some((_, n) =>
      gm.parts.has([...part.slice(0, n + 1), ''].join('|')),
    );
    // One they set to what the last update left there is no edit.
    const edited =
      gm.values.get(key) === value &&
      kept.get(key) !== value &&
      went.get(key) !== value;
    if ((inTheirs || edited) && has.get(key) !== value)
      fail("changed a GM's value", { key, value, now: has.get(key) });
  }

  // All that was written was listed, and picked.
  const listed = (key: string) =>
    picked.some((d) => {
      const at = keyOf(d.part);
      if (!d.paths.length) return key.startsWith(at.slice(0, -1));
      return d.paths.some((p) => key === at + p);
    });
  for (const key of new Set([...had.keys(), ...has.keys()]))
    if ((had.get(key) ?? '""') !== (has.get(key) ?? '""') && !listed(key))
      fail('wrote what it did not list', key);

  for (const doc of [now, file!]) {
    const keys = everyPart(doc).map((f) => keyOf(f.part));
    if (new Set(keys).size < keys.length) fail('two parts share an id', keys);
  }

  const left = differences.filter((d) => d.pick !== 'file');
  const next: Versions = {
    sent: file,
    stored: takeUnits(now, file!, left),
    file: v.file,
    foundry: now,
  };
  const back = compareDoc('doc|1', 'Doc', next).differences.filter(
    (d: Difference) => d.under !== 'foundry',
  );
  if (back.length) fail('came back', back);
  return next;
}

/** One document's life: sent, then edited on both sides and updated, again and again. */
function live(seed: number): void {
  const random = randomFrom(seed);
  const make = new Maker(random);
  const first = byPlace(make.document());
  const gm = noWork();
  const numbered = random.chance(0.5);
  const idle = random.chance(0.3);
  let v: Versions = { sent: first, stored: first, file: first, foundry: first };
  for (let round = 0; round < ROUNDS; round++) {
    const file = structuredClone(v.file!);
    const foundry = structuredClone(v.foundry!);
    for (let n = random.below(4); n > 0; n--) edit(file, make, noWork());
    for (let n = random.below(4); n > 0 && !idle; n--) edit(foundry, make, gm);
    if (!idle && random.chance(0.4)) sameName(file, foundry, gm, make);
    const sent = structuredClone(v.sent);
    // At times the first send couldn't be read back.
    const stored = !round && random.chance(0.1) ? null : v.stored;
    if (random.chance(0.6)) {
      const again = stored && random.chance(0.5) ? sent : null;
      renewGear(file, again, foundry, gm, make);
    }
    v = { sent, stored, file: numbered ? byPlace(file) : file, foundry };
    v = checkUpdate(v, gm, idle);
  }
}

describe('updates in a row', () => {
  it(
    "leave a GM's work, and write only what was listed",
    () => {
      const failed: string[] = [];
      let first = '';
      for (let n = 0; n < DOCS; n++)
        try {
          live(SEED + n);
        } catch (e) {
          first ||= `document ${SEED + n}: ${(e as Error).message}`;
          failed.push((e as Error).message.split(':')[0]);
        }
      const kinds = Object.groupBy(failed, (f) => f);
      const counts = Object.entries(kinds).map(([k, all]) => [k, all!.length]);
      expect({ counts: Object.fromEntries(counts), first }).toEqual({
        counts: {},
        first: '',
      });
    },
    30_000 + DOCS * 20,
  );
});
