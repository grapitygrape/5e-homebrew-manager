/**
 * The bridge writing over the world's own documents, in place
 * (foundry-homebrew-bridge/scripts/lib/write.js `updateDocuments`), on
 * documents that behave as Foundry's do.
 */
import { expect, it } from 'vitest';
import { updateDocuments } from '../../../../foundry-homebrew-bridge/scripts/lib/write.js';

type Data = Record<string, any>;

/** A document that holds items or effects, and refuses a name of "bad". */
class Doc {
  static metadata = { embedded: { Item: 'items', ActiveEffect: 'effects' } };
  calls: string[] = [];
  own: Data;
  items: Map<string, Doc>;
  effects: Map<string, Doc>;
  constructor({ items = [], effects = [], ...own }: Data) {
    const all = (list: Data[]) =>
      new Map(list.map((d) => [d._id as string, new Doc(d)]));
    this.own = own;
    this.items = all(items);
    this.effects = all(effects);
  }
  get name() {
    return this.own.name;
  }
  toObject(): Data {
    const list = (m: Map<string, Doc>) =>
      [...m.values()].map((d) => d.toObject());
    return structuredClone({
      ...this.own,
      items: list(this.items),
      effects: list(this.effects),
    });
  }
  async update(data: Data, options: Data) {
    expect(options.recursive).toBe(false);
    if (data.name === 'bad') throw new Error('name: not that');
    this.calls.push(Object.keys(data).join());
    Object.assign(this.own, data);
  }
  #list(type: string) {
    return type === 'Item' ? this.items : this.effects;
  }
  async deleteEmbeddedDocuments(type: string, ids: string[]) {
    for (const id of ids) this.#list(type).delete(id);
  }
  async createEmbeddedDocuments(type: string, list: Data[], options: Data) {
    expect(options.keepId).toBe(true);
    for (const d of list) this.#list(type).set(d._id, new Doc(d));
    return list;
  }
}

const wolf = () =>
  new Doc({
    _id: 'wolf',
    name: 'Wolf',
    folder: 'f1',
    system: { hp: 11, notes: 'old' },
    items: [
      { _id: 'bite', name: 'Bite', system: { reach: 5 }, effects: [] },
      { _id: 'howl', name: 'Howl' },
    ],
  });

it('sends only what differs, down to an item of a creature, and leaves where it is', async () => {
  const doc = wolf();
  const bite = doc.items.get('bite')!;
  const data = doc.toObject();
  data.folder = 'elsewhere';
  data.system = { hp: 20 };
  data.items = [
    {
      ...data.items[0],
      system: { reach: 10 },
      effects: [{ _id: 'prone', name: 'Prone' }],
    },
    { _id: 'claw', name: 'Claw', items: [], effects: [] },
  ];
  const result = await updateDocuments(new Map([['wolf', doc]]), [data]);
  expect(result).toMatchObject({ written: 1, failed: [] });
  expect(doc.toObject()).toMatchObject({ folder: 'f1', system: { hp: 20 } });
  expect(doc.own.system).not.toHaveProperty('notes');
  expect([...doc.items.keys()]).toEqual(['bite', 'claw']);
  // The same document as before: a token's or a macro's link to it holds.
  expect(doc.items.get('bite')).toBe(bite);
  expect(bite.toObject()).toMatchObject({
    system: { reach: 10 },
    effects: [{ name: 'Prone' }],
  });
  expect([doc.calls, bite.calls]).toEqual([['system'], ['system']]);
});

it('puts a document back when part of it is refused, and refuses one that is gone', async () => {
  const doc = wolf();
  const before = doc.toObject();
  const data = doc.toObject();
  data.system = { hp: 99 };
  data.items[1].name = 'bad';
  const { written, failed } = await updateDocuments(new Map([['wolf', doc]]), [
    data,
    { _id: 'gone', name: 'Gone' },
  ]);
  expect(written).toBe(0);
  expect(failed.map((f: { id: string }) => f.id)).toEqual(['wolf', 'gone']);
  expect(failed[0].error).toContain('the earlier one was kept');
  expect(doc.toObject()).toEqual(before);
});
