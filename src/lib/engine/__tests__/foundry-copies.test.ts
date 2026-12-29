/**
 * What the bridge answers `findCopies` and `packRead` with
 * (foundry-homebrew-bridge/scripts/copies.js and lib/copies.js), and what
 * `packWrite` removes, against a small fake Foundry whose documents fill in a
 * default, as dnd5e's do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copyMatches,
  describeCopy,
} from '../../../../foundry-homebrew-bridge/scripts/lib/copies.js';
import {
  findCopies,
  readPack,
} from '../../../../foundry-homebrew-bridge/scripts/copies.js';
import { writePack } from '../../../../foundry-homebrew-bridge/scripts/write.js';
import { NEPTUNIUM_ID } from '../../../../foundry-homebrew-bridge/scripts/lib/neptunium.js';

type Obj = Record<string, unknown>;
type Named = { name: string; type?: string };
const OURS = { 'foundry-homebrew-bridge': { source: 'TestBook' } };
const ID = (letter: string) => letter.repeat(16);

describe('copyMatches', () => {
  const entry = (name: string, type = 'spell') => ({ name, type });
  const names = (entries: Named[], wanted: Named[]) =>
    copyMatches(entries, wanted).map((e) => `${e.name} ${e.type}`);

  it('finds a name whatever its apostrophe, and not another type of it', () => {
    const entries = [
      entry("Fury's Revelry"),
      entry("Fury's Revelry", 'feat'),
      entry('Fury'),
    ];
    expect(names(entries, [{ name: 'Fury’s Revelry', type: 'spell' }])).toEqual(
      ["Fury's Revelry spell"],
    );
  });

  it('takes any type when none is asked for, and lists an entry once', () => {
    const entries = [entry('Spark'), entry('Spark', 'feat')];
    expect(
      names(entries, [{ name: 'Spark' }, { name: 'spark', type: 'feat' }]),
    ).toEqual(['Spark spell', 'Spark feat']);
  });

  it("doesn't take names with no Latin letters for one another", () => {
    expect(
      names([entry('火花'), entry('風')], [{ name: '風', type: 'spell' }]),
    ).toEqual(['風 spell']);
  });

  it('tells names apart by letters outside a-z, also beside ones inside', () => {
    const entries = ['Меч +1', 'Щит +1', 'がく 1', 'かく 1', 'Ægir', 'Gir'].map(
      (name) => entry(name),
    );
    for (const { name } of entries)
      expect(names(entries, [{ name }])).toEqual([`${name} spell`]);
    // Accents, case and punctuation still don't matter.
    expect(
      names(
        [entry('Épée du Façonneur'), entry('МЕЧ, (+1)')],
        [{ name: 'epee du faconneur' }, { name: 'Меч +1' }],
      ),
    ).toHaveLength(2);
  });

  it("doesn't take the parts of an emoji for letters", () => {
    const plain = [entry('Sword 1')];
    // A variation selector; a skin tone and a joiner; a digit in a keycap.
    for (const name of ['⚔\uFE0F Sword 1', '👩🏽\u200D🚒 Sword 1', 'Sword 1\uFE0F\u20E3'])
      expect(names(plain, [{ name }])).toEqual(['Sword 1 spell']);
  });
});

describe('describeCopy', () => {
  const place = {
    uuid: 'Item.x',
    where: { kind: 'world', label: 'World items' },
  };
  const copy = (raw: Obj) =>
    describeCopy({ name: 'Spark', type: 'spell', ...raw }, place);

  it('says when it has our mark', () => {
    expect(copy({ flags: OURS })).toEqual({
      uuid: 'Item.x',
      name: 'Spark',
      type: 'spell',
      where: place.where,
      ours: true,
      neptunium: false,
    });
  });

  it('says what it was copied from', () => {
    const uuid = 'Compendium.world.spells.Item.a';
    expect(
      copy({ flags: OURS, _stats: { compendiumSource: uuid } }),
    ).toMatchObject({ from: uuid, ours: true });
    expect(
      copy({ _stats: { compendiumSource: null, duplicateSource: uuid } }),
    ).toMatchObject({ from: uuid, ours: false });
  });

  it("says when it has Neptunium's mark", () => {
    expect(copy({ flags: { [NEPTUNIUM_ID]: { source: 'TB' } } })).toMatchObject(
      { ours: false, neptunium: true },
    );
  });

  it('says which book a plain one names', () => {
    expect(
      copy({ system: { source: { book: 'TB', custom: '' } } }),
    ).toMatchObject({ book: 'TB', ours: false, neptunium: false });
    expect(
      copy({ system: { source: { book: '', custom: 'My Table' } } }),
    ).toMatchObject({ book: 'My Table' });
    expect(copy({ system: {} })).not.toHaveProperty('book');
  });
});

// ── A fake Foundry ───────────────────────────────────────────────────────

/** Whatever changed something, in order. */
let did: string[];
let packs: Map<string, { store: Map<string, Obj> }>;

class FakeDocument {
  static TYPES = ['spell', 'feat', 'npc', 'character'];
  data: Obj;
  constructor(
    data: Obj,
    readonly context: { pack?: string } = {},
  ) {
    if (!FakeDocument.TYPES.includes(String(data.type)))
      throw new Error('invalid type');
    this.data = { filledIn: true, ...data };
  }
  get id() {
    return String(this.data._id);
  }
  get name() {
    return this.data.name;
  }
  get type() {
    return this.data.type;
  }
  get uuid() {
    return this.context.pack
      ? `Compendium.${this.context.pack}.Item.${this.id}`
      : `Item.${this.id}`;
  }
  /** As Foundry marks one that no longer validates. */
  get invalid() {
    return !!this.data.invalid;
  }
  toObject() {
    return structuredClone(this.data);
  }
}

function makePack(collection: string, docs: Obj[], extra: Obj = {}) {
  const index = new Map(
    docs.map((d) => [
      String(d._id),
      { _id: d._id, name: d.name, type: d.type } as Obj,
    ]),
  );
  const store = new Map(docs.map((d) => [String(d._id), d]));
  const [scope] = collection.split('.');
  const pack = {
    collection,
    documentName: 'Item',
    metadata: {
      label: `Label of ${collection}`,
      ...(scope === 'world'
        ? { packageName: 'greyhollow', packageType: 'world' }
        : { packageName: scope, packageType: 'module' }),
    },
    locked: false,
    store,
    folders: new Map([['loot', { id: 'loot', name: 'Loot' }]]),
    // Foundry's collections give their values.
    index: Object.assign(index, { [Symbol.iterator]: () => index.values() }),
    opened: [] as string[],
    getIndex: async () => index,
    getDocuments: async ({ _id__in }: { _id__in: string[] }) => {
      pack.opened.push(..._id__in);
      // Building one can throw, and then none of them come.
      if (_id__in.some((id) => store.get(id)?.throws)) throw new Error('no');
      return _id__in.flatMap((id) =>
        store.has(id)
          ? [new FakeDocument(store.get(id)!, { pack: collection })]
          : [],
      );
    },
    configure: async (c: { locked: boolean }) => {
      did.push(c.locked ? 'lock' : 'unlock');
      pack.locked = c.locked;
    },
    documentClass: class extends FakeDocument {
      static async createDocuments(list: Obj[]) {
        if (pack.locked) throw new Error('locked');
        const taken = list.filter((d) => !d.bad);
        for (const d of taken) {
          did.push(`create ${String(d.name)}`);
          store.set(String(d._id), d);
          index.set(String(d._id), d);
        }
        return taken.map((d) => ({ id: d._id }));
      }
      static async deleteDocuments(ids: string[]) {
        if (pack.locked) throw new Error('locked');
        const gone: { id: string }[] = [];
        for (const id of ids) {
          const doc = store.get(id);
          if (doc?.stuck) throw new Error('in use');
          // A hook can stop one.
          if (doc?.held) continue;
          did.push(`delete ${String(doc?.name)}`);
          store.delete(id);
          index.delete(id);
          // Foundry deletes one that no longer validates, and leaves it out of its answer.
          if (!doc?.invalid) gone.push({ id });
        }
        return gone;
      }
    },
    ...extra,
  };
  packs.set(collection, pack);
  return pack;
}

const spell = (letter: string, name: string, extra: Obj = {}): Obj => ({
  _id: ID(letter),
  name,
  type: 'spell',
  ...extra,
});
let items: FakeDocument[];
let actors: FakeDocument[];

beforeEach(() => {
  did = [];
  packs = new Map();
  items = [];
  actors = [];
  vi.stubGlobal('game', {
    packs: {
      get: (id: string) => packs.get(id),
      [Symbol.iterator]: () => packs.values(),
    },
    get items() {
      return items;
    },
    get actors() {
      return actors;
    },
    folders: new Map([['test', { name: 'Testing' }]]),
    world: { id: 'greyhollow', title: 'Greyhollow' },
    modules: new Map([['reef', { title: 'Reef Atlas' }]]),
    i18n: { format: (k: string) => k },
  });
  vi.stubGlobal('foundry', { utils: { deepClone: structuredClone } });
  vi.stubGlobal('fromUuid', async (uuid: string) => {
    const [, scope, name, , id] = uuid.split('.');
    const data = packs.get(`${scope}.${name}`)?.store.get(id);
    return data ? new FakeDocument(data) : null;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('findCopies', () => {
  const wanted = [{ name: 'Spark', documentName: 'Item', type: 'spell' }];

  it('says where each one is, and opens only the ones named so', async () => {
    const world = makePack('world.spells', [
      spell('a', 'Spark', { folder: 'loot', flags: OURS }),
      spell('b', 'Gust'),
    ]);
    makePack('reef.spells', [spell('c', 'Spark')]);
    items = [
      new FakeDocument(spell('d', 'SPARK', { folder: 'test' })),
      new FakeDocument(spell('e', 'Gust')),
    ];
    const { copies } = await findCopies({ wanted });
    expect(copies.map((c: Obj) => [c.uuid, c.where])).toEqual([
      [
        `Item.${ID('d')}`,
        { kind: 'world', label: 'World items', folder: 'Testing' },
      ],
      [
        `Compendium.world.spells.Item.${ID('a')}`,
        {
          kind: 'compendium',
          label: 'Label of world.spells',
          folder: 'Loot',
          packageType: 'world',
          packageTitle: 'Greyhollow',
        },
      ],
      [
        `Compendium.reef.spells.Item.${ID('c')}`,
        {
          kind: 'compendium',
          label: 'Label of reef.spells',
          packageType: 'module',
          packageTitle: 'Reef Atlas',
        },
      ],
    ]);
    expect(world.opened).toEqual([ID('a')]);
  });

  it('says which sidebar folders a compendium is in, outermost first', async () => {
    const books = { name: 'Books', ancestors: [] };
    const shelf = { name: 'Shelf', ancestors: [books] };
    // Foundry gives a folder's own parent first.
    const reef = { name: 'Reef', ancestors: [shelf, books] };
    makePack('world.spells', [spell('a', 'Spark')], { folder: reef });
    makePack('reef.spells', [spell('b', 'Spark')], { folder: books });
    makePack('world.loose', [spell('c', 'Spark')], { folder: null });
    const { copies } = await findCopies({ wanted });
    expect(copies.map((c: Obj) => (c.where as Obj).path)).toEqual([
      ['Books', 'Shelf', 'Reef'],
      ['Books'],
      undefined,
    ]);
    expect(copies[2].where).not.toHaveProperty('path');
  });

  it("names the compendia with a match it couldn't open, once each", async () => {
    const no = {
      getDocuments: async () => Promise.reject(new Error('no')),
      metadata: { label: 'Gear', packageName: 'w', packageType: 'world' },
    };
    makePack('world.gear', [spell('a', 'Spark')], no);
    makePack('world.gear-2', [spell('b', 'Spark')], no);
    // Its list has one that Foundry then doesn't give, as with one that isn't valid.
    makePack('world.half', [spell('c', 'Spark'), spell('d', 'Spark')], {
      getDocuments: async () => [new FakeDocument(spell('c', 'Spark'))],
    });
    // Nothing in it is asked for, so nothing is missed.
    makePack('world.other', [spell('e', 'Gust')], no);
    makePack('world.fine', [spell('f', 'Spark')]);
    const { copies, unread } = await findCopies({ wanted });
    expect(unread).toEqual(['Gear', 'Label of world.half']);
    expect(copies).toHaveLength(2);
    packs.delete('world.gear');
    packs.delete('world.gear-2');
    packs.delete('world.half');
    expect((await findCopies({ wanted })).unread).toEqual([]);
  });

  it('keeps the rest when a compendium fails, or has no list', async () => {
    makePack('world.broken', [spell('a', 'Spark')], {
      getDocuments: async () => Promise.reject(new Error('no')),
    });
    makePack('world.unread', [spell('b', 'Spark')], { index: undefined });
    makePack('world.fine', [spell('c', 'Spark')]);
    const { copies } = await findCopies({ wanted });
    expect(copies.map((c: Obj) => c.uuid)).toEqual([
      `Compendium.world.fine.Item.${ID('c')}`,
    ]);
  });

  it("never lists a player's character, in the world or a compendium", async () => {
    const people = [
      { _id: ID('a'), name: 'Mira', type: 'character' },
      { _id: ID('b'), name: 'Mira', type: 'npc' },
    ];
    actors = people.map((d) => new FakeDocument(d));
    const pack = makePack('world.people', people, { documentName: 'Actor' });
    const { copies } = await findCopies({
      wanted: [{ name: 'Mira', documentName: 'Actor' }],
    });
    expect(copies.map((c: Obj) => c.type)).toEqual(['npc', 'npc']);
    expect(pack.opened).toEqual([ID('b')]);
  });
});

describe('packRead', () => {
  it('gives the documents by id, says which are missing, and leaves a locked compendium locked', async () => {
    const pack = makePack(
      'world.spells',
      [spell('a', 'Spark'), spell('b', 'Gust')],
      { locked: true },
    );
    const out = await readPack({
      pack: 'world.spells',
      ids: [ID('b'), ID('z')],
    });
    expect(out).toEqual({
      stored: [{ ...spell('b', 'Gust'), filledIn: true }],
      missing: [ID('z')],
      unreadable: [],
      forms: [],
    });
    expect(pack.locked).toBe(true);
    expect(did).toEqual([]);
  });

  it("tells one it has but can't read from one it lacks", async () => {
    const pack = makePack('world.spells', [
      spell('a', 'Spark'),
      spell('b', 'Worn', { invalid: true }),
      spell('c', 'Cracked', { throws: true }),
      spell('d', 'Withheld'),
    ]);
    // On the list, and not in what the server gives.
    pack.store.delete(ID('d'));
    const ids = ['a', 'b', 'c', 'd', 'z'].map(ID);
    const read = () => readPack({ pack: 'world.spells', ids });
    expect(await read()).toMatchObject({
      stored: [{ name: 'Spark' }],
      missing: [ID('z')],
      unreadable: [ID('b'), ID('c'), ID('d')],
    });
    // The world's own trouble is no document's.
    pack.getDocuments = async () => Promise.reject(new Error('offline'));
    await expect(read()).rejects.toThrow('offline');
  });

  it('gives each document it was handed as Foundry has it, in their order, and null for one it refuses', async () => {
    const pack = makePack('world.spells', []);
    const documents = [
      spell('a', 'Spark'),
      { ...spell('b', 'Odd'), type: 'starship' },
      spell('c', 'Gust'),
    ];
    const { forms } = await readPack({
      pack: 'world.spells',
      ids: [],
      documents,
    });
    expect(forms).toEqual([
      { ...spell('a', 'Spark'), filledIn: true },
      null,
      { ...spell('c', 'Gust'), filledIn: true },
    ]);
    expect(did).toEqual([]);
    expect(pack.store.size).toBe(0);
  });

  it("looks up a creature's linked gear, as a write does", async () => {
    makePack('reef.gear', [
      { ...spell('g', 'Cutlass'), system: { weight: 3 } },
    ]);
    makePack('world.creatures', []);
    const gear = {
      _id: ID('i'),
      name: 'Cutlass',
      type: 'spell',
      system: {},
      flags: {
        'foundry-homebrew-bridge': {
          compendiumSource: `Compendium.reef.gear.Item.${ID('g')}`,
        },
      },
    };
    const { forms } = await readPack({
      pack: 'world.creatures',
      ids: [],
      documents: [{ _id: ID('n'), name: 'Mira', type: 'npc', items: [gear] }],
    });
    expect((forms[0] as Obj).items).toEqual([
      expect.objectContaining({ _id: ID('i'), system: { weight: 3 } }),
    ]);
  });

  it("fails for a compendium that isn't there", async () => {
    await expect(readPack({ pack: 'world.gone', ids: [] })).rejects.toThrow(
      'HM-BRIDGE.err-no-pack',
    );
  });
});

describe('packWrite with documents to remove', () => {
  it('deletes them last, and only the ones there', async () => {
    const pack = makePack('world.spells', [
      spell('a', 'Old'),
      spell('b', 'Kept'),
    ]);
    const out = await writePack({
      pack: 'world.spells',
      documents: [spell('c', 'New')],
      remove: [ID('a'), ID('a'), ID('z')],
    });
    expect(did).toEqual(['create New', 'delete Old']);
    expect(out).toMatchObject({ written: 1, removed: 1, failed: [] });
    expect([...pack.store.keys()]).toEqual([ID('b'), ID('c')]);
  });

  it("doesn't delete one it was also given: refused, its old version stays", async () => {
    const pack = makePack('world.spells', [spell('a', 'Old')]);
    const out = await writePack({
      pack: 'world.spells',
      documents: [spell('a', 'New', { bad: true })],
      remove: [ID('a')],
    });
    expect(pack.store.get(ID('a'))?.name).toBe('Old');
    expect(out).toMatchObject({ written: 0, removed: 0 });
  });

  it("names the ones that couldn't be deleted, apart from what it refused to write", async () => {
    const pack = makePack('world.spells', [
      spell('a', 'Old', { stuck: true }),
      spell('b', 'Held', { held: true }),
    ]);
    const write = (remove: string[]) =>
      writePack({
        pack: pack.collection,
        documents: [spell('c', 'New'), spell('d', 'Odd', { bad: true })],
        remove,
      });
    expect(await write([ID('a')])).toMatchObject({
      written: 1,
      removed: 0,
      failed: [{ name: 'Odd' }],
      notRemoved: [{ id: ID('a'), name: 'Old', error: 'in use' }],
    });
    expect((await write([ID('b')])).notRemoved).toEqual([
      { id: ID('b'), name: 'Held', error: "Foundry didn't delete it" },
    ]);
  });

  it("counts one that no longer validates, which Foundry deletes but doesn't mention", async () => {
    makePack('world.spells', [spell('a', 'Old', { invalid: true })]);
    const out = await writePack({
      pack: 'world.spells',
      documents: [],
      remove: [ID('a')],
    });
    expect(out).toMatchObject({ removed: 1, notRemoved: [] });
  });

  it('locks a compendium it had to unlock again, also when it fails, and no other', async () => {
    const pack = makePack('world.spells', [spell('a', 'Old')], {
      locked: true,
    });
    await writePack({ pack: 'world.spells', documents: [], remove: [ID('a')] });
    expect(did).toEqual(['unlock', 'delete Old', 'lock']);
    pack.getIndex = async () => Promise.reject(new Error('offline'));
    await expect(
      writePack({ pack: 'world.spells', documents: [] }),
    ).rejects.toThrow('offline');
    expect(pack.locked).toBe(true);
    did = [];
    makePack('world.open', [spell('b', 'Old')]);
    await writePack({ pack: 'world.open', documents: [], remove: [ID('b')] });
    expect(did).toEqual(['delete Old']);
  });
});

describe("packWrite over a document Foundry has but can't read", () => {
  it.each([{ invalid: true }, { throws: true }])(
    'leaves it alone and names it; the others are written (%o)',
    async (why) => {
      const pack = makePack('world.spells', [
        spell('a', 'Worn', why),
        spell('b', 'Old'),
      ]);
      const out = await writePack({
        pack: 'world.spells',
        documents: [spell('a', 'New a'), spell('b', 'New b'), spell('c', 'C')],
      });
      expect(did).toEqual(['delete Old', 'create New b', 'create C']);
      expect(pack.store.get(ID('a'))?.name).toBe('Worn');
      expect(out).toMatchObject({ written: 2, replaced: 1 });
      expect(out.failed).toEqual([
        {
          id: ID('a'),
          name: 'New a',
          error: expect.stringContaining("can't read"),
        },
      ]);
    },
  );
});

it('the bridge says it can do both, and answers them', async () => {
  makePack('world.spells', [spell('a', 'Spark')]);
  const on: Record<string, (e: { data: string }) => void> = {};
  let features: string[] = [];
  const posts: Obj[] = [];
  vi.stubGlobal('Hooks', { on() {}, once() {}, callAll() {} });
  vi.stubGlobal('window', { location: { origin: 'http://localhost:30000' } });
  Object.assign((globalThis as unknown as { game: object }).game, {
    settings: { get: () => 'http://manager.test' },
  });
  vi.stubGlobal(
    'EventSource',
    class {
      constructor(url: string) {
        features = new URL(url).searchParams.get('features')!.split(',');
      }
      addEventListener(name: string, fn: (e: { data: string }) => void) {
        on[name] = fn;
      }
      close() {}
    },
  );
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    if (url.endsWith('/result')) posts.push(JSON.parse(init.body));
    return { ok: true };
  });
  const bridge =
    await import('../../../../foundry-homebrew-bridge/scripts/bridge.js');
  bridge.connect();
  expect(features).toEqual(expect.arrayContaining(['findCopies', 'packRead']));
  const ask = async (command: Obj) => {
    on.command({ data: JSON.stringify({ requestId: 'r', ...command }) });
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    return posts.pop();
  };
  expect(
    await ask({
      action: 'findCopies',
      wanted: [{ name: 'Spark', documentName: 'Item' }],
    }),
  ).toMatchObject({ ok: true, copies: [{ name: 'Spark' }] });
  expect(
    await ask({
      action: 'packRead',
      pack: 'world.spells',
      ids: [ID('a')],
      documents: [],
    }),
  ).toMatchObject({ ok: true, stored: [{ name: 'Spark' }], missing: [] });
  bridge.disconnect();
});
