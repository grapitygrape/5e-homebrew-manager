/**
 * lib/foundry-file.ts over a fake world that stores documents as dnd5e 6 does:
 * which of a GM's edits can go into the homebrew file, and that the file says the
 * same as Foundry with them in it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { planFields } from '../engine/foundry/json-edit.ts';
import type { Obj } from '../util.ts';
import { readableWorld, resetDisk } from './fake-world.ts';

vi.mock(
  '#lib/api/index.ts',
  async () => (await import('./fake-world.ts')).fakeApi,
);

const { sendBook, sendTicked } = await import('../foundry-send.ts');
const { compareEntry } = await import('../foundry-compare.ts');
const { withFileOffers } = await import('../foundry-file.ts');

const S = 'TTR';
const WORLD = { key: 'greyhollow', name: 'Greyhollow' };

const SPARK: Obj = {
  name: 'Tallow Spark',
  source: S,
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 120 } },
  components: { v: true },
  duration: [
    {
      type: 'timed',
      duration: { type: 'minute', amount: 1 },
      concentration: true,
    },
  ],
  savingThrow: ['dexterity'],
  damageInflict: ['fire'],
  entries: [
    'The target makes a Dexterity saving throw, taking {@damage 2d6} fire damage on a failed save.',
  ],
};
const WISP: Obj = {
  name: 'Ember Wisp',
  source: S,
  size: ['T'],
  type: 'elemental',
  alignment: ['N'],
  ac: [{ ac: 12, from: ['natural armor'] }],
  hp: { average: 3, formula: '1d6' },
  speed: { walk: 30, fly: { number: 20, condition: '(in light)' } },
  str: 10,
  dex: 10,
  con: 10,
  int: 10,
  wis: 10,
  cha: 10,
  passive: 10,
  cr: '0',
  trait: [{ name: 'Lit', entries: ['It sheds light.'] }],
};
const HOOK: Obj = {
  name: 'Wick Hook',
  source: S,
  type: 'M',
  rarity: 'rare',
  reqAttune: true,
  weight: 2,
  value: 1500,
  weapon: true,
  weaponCategory: 'martial',
  property: ['T', 'V'],
  dmg1: '1d6',
  dmg2: '1d8',
  dmgType: 'S',
  range: '20/60',
  entries: ['It glints.'],
};
const PLATE: Obj = {
  name: 'Wax Plate',
  source: S,
  type: 'HA',
  rarity: 'none',
  armor: true,
  ac: 18,
  weight: 65,
  entries: ['It creaks.'],
};

/** What dnd5e 6 makes of the older fields the exporter writes. */
function stored(doc: Obj): Obj {
  const system = doc.system as Obj;
  if ('rarity' in system) {
    system.rarities = system.rarity ? [system.rarity] : [];
    delete system.rarity;
  }
  const { ac, movement } = (system.attributes ?? {}) as Record<string, Obj>;
  if (ac?.calc) {
    if (ac.calc === 'flat') ac.override = ac.flat;
    ac.calcs = ac.calc === 'natural' ? ['natural'] : ['unarmored', 'armored'];
    delete ac.calc;
  }
  if (movement && !movement.speeds) {
    movement.speeds = {};
    for (const move of ['walk', 'burrow', 'climb', 'fly', 'swim'])
      if (move in movement) {
        (movement.speeds as Obj)[move] = movement[move];
        delete movement[move];
      }
  }
  return doc;
}

let w: ReturnType<typeof readableWorld>;
beforeEach(() => {
  resetDisk();
  w = readableWorld({
    _meta: { sources: [{ json: S, abbreviation: S, full: 'The Tallow Road' }] },
  });
  w.hooks.stored = stored;
});

/** The one entry the file has, sent. */
async function sent(prop: string, record: Obj) {
  w.file.brew[prop] = [structuredClone(record)];
  const [row] = sendBook(w.file.brew, []).rows;
  const target = { file: 'f', clientId: 'c', world: WORLD, row: row.id };
  await sendTicked({ ...target, clear: false, ticked: 'all' }, w.io);
  return () => compareEntry(target, w.io);
}
const offered = async (
  compare: () => ReturnType<typeof compareEntry>,
  validate: ((brew: Obj) => string[]) | null = null,
) => withFileOffers(await compare(), w.io, async () => validate);
/** One of a document's fields, by its path. */
function put(doc: Obj, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at = doc;
  for (const key of keys) at = (at[key] ??= {}) as Obj;
  at[last] = value;
}

type Case = [what: string, record: Obj, edits: Obj, into: Obj];
const cases = (prop: string, all: Case[]) =>
  all.map(([what, ...c]): [string, string, Obj, Obj, Obj] => [
    what,
    prop,
    ...c,
  ]);

describe('a value the file has a field for', () => {
  it.each([
    ...cases('spell', [
      [
        'Range',
        SPARK,
        { 'system.range.value': '60' },
        { range: { type: 'point', distance: { type: 'feet', amount: 60 } } },
      ],
      [
        'Range',
        SPARK,
        { 'system.range.units': 'touch', 'system.range.value': '' },
        { range: { type: 'point', distance: { type: 'touch' } } },
      ],
      ['Level', SPARK, { 'system.level': 3 }, { level: 3 }],
      ['School', SPARK, { 'system.school': 'nec' }, { school: 'N' }],
      // The button has the old one still, which dnd5e doesn't use.
      [
        'Activation',
        SPARK,
        { 'system.activation.type': 'bonus' },
        { time: [{ number: 1, unit: 'bonus' }] },
      ],
      [
        'Duration',
        SPARK,
        { 'system.duration.value': '1', 'system.duration.units': 'hour' },
        {
          duration: [
            {
              type: 'timed',
              duration: { type: 'hour', amount: 1 },
              concentration: true,
            },
          ],
        },
      ],
      [
        'Properties',
        SPARK,
        { 'system.properties': ['vocal'] },
        {
          duration: [
            { type: 'timed', duration: { type: 'minute', amount: 1 } },
          ],
        },
      ],
    ]),
    ...cases('monster', [
      [
        'Armor Class',
        WISP,
        { 'system.attributes.ac.flat': 14 },
        { ac: [{ ac: 14, from: ['natural armor'] }] },
      ],
      // dnd5e 6 has a number that's set beside the flat one.
      [
        'Armor Class',
        { ...WISP, ac: [12] },
        { 'system.attributes.ac.override': 15 },
        { ac: [15] },
      ],
      [
        'Hit points',
        WISP,
        {
          'system.attributes.hp.max': 7,
          'system.attributes.hp.value': 7,
          'system.attributes.hp.formula': '2d6',
        },
        { hp: { average: 7, formula: '2d6' } },
      ],
      ['Strength', WISP, { 'system.abilities.str.value': 14 }, { str: 14 }],
      [
        'Speed',
        WISP,
        {
          'system.attributes.movement.speeds.walk': '40',
          'system.attributes.movement.speeds.fly': '50',
        },
        { speed: { walk: 40, fly: { number: 50, condition: '(in light)' } } },
      ],
      [
        'Size',
        WISP,
        {
          'system.traits.size': 'lg',
          'prototypeToken.width': 2,
          'prototypeToken.height': 2,
        },
        { size: ['L'] },
      ],
    ]),
    ...cases('item', [
      ['Weight', HOOK, { 'system.weight.value': 3.5 }, { weight: 3.5 }],
      [
        'Price',
        HOOK,
        { 'system.price.value': 25, 'system.price.denomination': 'sp' },
        { value: 250 },
      ],
      [
        'Rarity',
        HOOK,
        { 'system.rarities': ['veryRare'] },
        { rarity: 'very rare' },
      ],
      [
        'Attunement',
        HOOK,
        { 'system.attunement': 'optional' },
        { reqAttune: 'optional' },
      ],
      [
        'Damage',
        HOOK,
        {
          'system.damage.base.number': 2,
          'system.damage.base.types': ['fire'],
          'system.damage.versatile.denomination': 10,
        },
        { dmg1: '2d6', dmg2: '1d10', dmgType: 'F' },
      ],
      [
        'Range',
        HOOK,
        { 'system.range.value': 30, 'system.range.long': 120 },
        { range: '30/120' },
      ],
      ['Armor Class', PLATE, { 'system.armor.value': 17 }, { ac: 17 }],
    ]),
  ])('%s of a %s', async (what, prop, record, edits, into) => {
    const compare = await sent(prop, record);
    w.edit(String(record.name), (doc) => {
      for (const [path, value] of Object.entries(edits)) put(doc, path, value);
    });
    const c = await offered(compare);
    expect(c.differences.map((d) => d.what)).toContain(what);
    const offers = c.inFile ?? [];
    expect(offers.flatMap((o) => o.ids).sort()).toEqual(
      c.differences.map((d) => d.id).sort(),
    );

    const plan = planFields(
      JSON.stringify(w.file.brew, null, '\t'),
      c.entry!,
      offers.flatMap((o) => o.sets),
    )!;
    expect(plan.after).toEqual({ ...record, ...into });
    w.file.brew = JSON.parse(plan.text) as Obj;
    expect((await compare()).differences).toEqual([]);
  });
});

describe('a value that stays for the list', () => {
  const none = async (
    prop: string,
    record: Obj,
    edit: (doc: Obj) => void,
    validate?: (brew: Obj) => string[],
  ) => {
    const compare = await sent(prop, record);
    w.edit(String(record.name), edit);
    const c = await offered(compare, validate);
    expect(c.differences.length).toBeGreaterThan(0);
    expect(c.inFile).toBeUndefined();
  };

  it.each<[string, string, Obj, Obj]>([
    // The file has one number for both.
    [
      'hit points with only the most changed',
      'monster',
      WISP,
      { 'system.attributes.hp.max': 9 },
    ],
    [
      'a speed that is as fast as another',
      'monster',
      { ...WISP, speed: { walk: 30, climb: true } },
      { 'system.attributes.movement.speeds.climb': '20' },
    ],
    [
      'a price in a coin the file has no way to say',
      'item',
      HOOK,
      { 'system.price.value': 5, 'system.price.denomination': 'ep' },
    ],
    ['damage with a bonus', 'item', HOOK, { 'system.damage.base.bonus': '2' }],
    [
      'who may attune',
      'item',
      { ...HOOK, reqAttune: 'by a chandler' },
      { 'system.attunement': 'optional' },
    ],
    ['a formula', 'spell', SPARK, { 'system.range.value': '10 * @item.level' }],
  ])('%s', async (_what, prop, record, edits) => {
    await none(prop, record, (doc) => {
      for (const [path, value] of Object.entries(edits)) put(doc, path, value);
    });
  });

  it('what the brew schema has something against', async () => {
    const level = (doc: Obj) => put(doc, 'system.level', 3);
    const [low, high] = ['is odd', 'is too high'];
    await none('spell', SPARK, level, (brew) =>
      (brew.spell as Obj[]).flatMap((s) => (s.level === 3 ? [low, high] : low)),
    );
  });

  it('one that would change something else, and not the others with it', async () => {
    const compare = await sent('spell', SPARK);
    w.edit('Tallow Spark', (doc) => {
      put(doc, 'system.level', 3);
      // A spell with a range of self has itself for a target, by the file.
      put(doc, 'system.range.units', 'self');
      put(doc, 'system.range.value', '');
    });
    const c = await offered(compare);
    expect(c.differences.map((d) => d.what).sort()).toEqual(['Level', 'Range']);
    const [level] = c.differences.filter((d) => d.what === 'Level');
    expect(c.inFile?.map((o) => o.ids)).toEqual([[level.id]]);
  });

  it('one that another entry takes from this one, as that would change with it', async () => {
    w.file.brew.baseitem = [
      structuredClone(PLATE),
      {
        name: 'Tallow Plate',
        source: S,
        _copy: { name: 'Wax Plate', source: S },
      },
    ];
    const row = sendBook(w.file.brew, []).rows.find(
      (r) => r.name === 'Wax Plate',
    )!;
    const target = { file: 'f', clientId: 'c', world: WORLD, row: row.id };
    await sendTicked({ ...target, clear: false, ticked: 'all' }, w.io);
    w.edit('Wax Plate', (doc) => put(doc, 'system.weight.value', 40));
    const c = await offered(() => compareEntry(target, w.io));
    expect(c.differences.map((d) => d.what)).toEqual(['Weight']);
    expect(c.inFile).toBeUndefined();
  });

  it('one that comes from somewhere else by now, as a price from the price list', async () => {
    const compare = await sent('item', HOOK);
    w.edit('Wick Hook', (doc) => put(doc, 'system.price.value', 25));
    const c = await compare();
    w.io.prices = async () =>
      ({ rows: [{ name: 'Wick Hook', source: ['*'], cost: 25 }] }) as never;
    expect(await withFileOffers(c, w.io, async () => null)).toBe(c);
  });

  it("a reaction's trigger, which would be left with another casting time", async () => {
    const condition = 'which you take when you are hit';
    await none(
      'spell',
      { ...SPARK, time: [{ number: 1, unit: 'reaction', condition }] },
      (doc) => put(doc, 'system.activation.type', 'action'),
    );
  });
});

describe('what it costs', () => {
  it('reads each thing once, however many changes are tried one by one', async () => {
    const compare = await sent('spell', SPARK);
    w.edit('Tallow Spark', (doc) => {
      put(doc, 'system.level', 3);
      put(doc, 'system.school', 'nec');
      put(doc, 'system.range.units', 'self');
      put(doc, 'system.range.value', '');
    });
    const c = await compare();
    const asked: Record<string, number> = {};
    const count = <F extends (...ask: never[]) => unknown>(
      name: string,
      fn: F,
    ) =>
      ((...ask: never[]) => {
        asked[name] = (asked[name] ?? 0) + 1;
        return fn(...ask);
      }) as F;
    const io = {
      ...w.io,
      read: count('read', w.io.read),
      prices: count('prices', async () => ({ rows: [] }) as never),
      intake: count('intake', async () => null as never),
      siteFiles: count(
        'siteFiles',
        async () => ({ files: [], complete: true }) as never,
      ),
    };
    const got = await withFileOffers(c, io, async () => null);
    expect(got.inFile).toHaveLength(2);
    expect(asked).toEqual({ read: 1, prices: 1, intake: 1, siteFiles: 1 });
  });

  it('builds and asks nothing when the table has nothing for what is listed', async () => {
    const compare = await sent('spell', SPARK);
    w.edit('Tallow Spark', (doc) =>
      put(doc, 'system.description.value', '<p>Hm.</p>'),
    );
    const c = await compare();
    const asked: string[] = [];
    const io = Object.fromEntries(
      Object.entries(w.io).map(([name, fn]) => [
        name,
        (...ask: never[]) => {
          asked.push(name);
          return (fn as (...a: never[]) => unknown)(...ask);
        },
      ]),
    ) as unknown as typeof w.io;
    expect(await withFileOffers(c, io, async () => null)).toBe(c);
    expect(asked).toEqual([]);
  });

  it('leaves an entry alone that takes its fields from another', async () => {
    w.file.brew.spell = [
      structuredClone(SPARK),
      {
        name: 'Tallow Flash',
        source: S,
        _copy: { name: 'Tallow Spark', source: S },
      },
    ];
    const row = sendBook(w.file.brew, []).rows.find(
      (r) => r.name === 'Tallow Flash',
    )!;
    const target = { file: 'f', clientId: 'c', world: WORLD, row: row.id };
    await sendTicked({ ...target, clear: false, ticked: 'all' }, w.io);
    w.edit('Tallow Flash', (doc) => put(doc, 'system.range.value', '60'));
    const c = await offered(() => compareEntry(target, w.io));
    expect(c.differences.map((d) => d.what)).toEqual(['Range']);
    expect(c.inFile).toBeUndefined();
  });
});
