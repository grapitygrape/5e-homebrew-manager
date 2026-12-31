/**
 * engine/foundry/saved-edits.ts, make-edit.ts and apply-edits.ts over made-up
 * documents: what is saved of a difference, how it goes on a later build, and
 * when it doesn't. Two worlds are in state/foundry-update.test.ts. The fields a
 * form renames are those of documents read back from a dnd5e 6 world.
 */
import { describe, expect, it } from 'vitest';
import { emptyOverlay } from '../intake/overlay.ts';
import {
  compareDoc,
  type Added,
  type Difference,
} from '../foundry/doc-merge.ts';
import { applyEdits, partsHere } from '../foundry/apply-edits.ts';
import { editOf, type Compared } from '../foundry/make-edit.ts';
import {
  asideNote,
  changedEdits,
  editsDone,
  editsText,
  isChange,
  isKept,
  parseEdits,
  savedOf,
  undoneEdits,
  whyAside,
  type EditsUndo,
  type SavedEdit,
} from '../foundry/saved-edits.ts';
import { versionHash, type SendRow } from '../foundry/send-rows.ts';
import type { ExportedPack } from '../json-renderer/foundry/index.ts';
import { valueHash } from '../intake/state.ts';
import { fieldsFor } from '../foundry/file-fields.ts';
import type { Obj } from '../../util.ts';

/** A 16-character id that says what it's for. */
const id = (name: string): string => name.padEnd(16, '0').slice(0, 16);
const LAMP = id('Lamp');

const burn = (at: string, reach = '30'): Obj => ({
  _id: id(at),
  type: 'save',
  name: 'Burn',
  range: { value: reach, units: 'ft' },
  effects: [{ _id: id('eGlow') }],
});
const snuff = (at: string): Obj => ({
  _id: id(at),
  type: 'utility',
  name: 'Snuff',
  range: { value: '5', units: 'ft' },
});
const byId = (parts: Obj[]): Obj =>
  Object.fromEntries(parts.map((p) => [String(p._id), p]));

/** An item as the exporter writes it: its rarity under the older name. */
const lamp = (
  activities: Obj[] = [burn('a1'), snuff('a2')],
  more: Obj = {},
): Obj => ({
  _id: LAMP,
  name: 'Lamp',
  type: 'equipment',
  system: {
    description: { value: '<p>It glows.</p>' },
    rarity: 'rare',
    activities: byId(activities),
  },
  effects: [{ _id: id('eGlow'), name: 'Glow', type: 'base', statuses: [] }],
  ...more,
});
/** What dnd5e 6 makes of a document's older fields when it stores it. */
function form(doc: Obj): Obj {
  const out = structuredClone(doc);
  const system = out.system as Obj;
  if (system.rarity) {
    system.rarities = [system.rarity];
    delete system.rarity;
  }
  const { ac, movement } = (system.attributes ?? {}) as {
    ac?: Obj;
    movement?: Obj;
  };
  if (ac?.calc === 'flat') {
    delete ac.calc;
    Object.assign(ac, {
      calcs: ['unarmored', 'armored'],
      formulas: [],
      override: ac.flat,
    });
  }
  if (movement?.walk) {
    movement.speeds = { walk: movement.walk };
    delete movement.walk;
  }
  return out;
}

const pack = (...docs: Obj[]): ExportedPack[] => [
  {
    key: 'item',
    label: 'Items',
    documentName: 'Item',
    documents: docs.map((data) => ({
      name: String(data.name),
      data,
      notes: [],
    })),
  } as unknown as ExportedPack,
];
const dataOf = (packs: ExportedPack[]): Obj => packs[0].documents[0].data;
const KEY = `item|${LAMP}`;
const activities = (doc: Obj) =>
  Object.values((doc.system as Obj).activities as Obj) as Obj[];
const activity = (doc: Obj, name: string) =>
  activities(doc).find((a) => a.name === name)!;
const rangeOf = (doc: Obj, name: string) =>
  (activity(doc, name).range as Obj).value;

const WORLD = { key: 'greyhollow', since: 'first' };

/** `built` sent and stored, then `edit` made in Foundry; what a build of `file` lists against that. */
function listed(
  built: Obj,
  edit: (doc: Obj) => void,
  file = built,
  stored = form(built),
) {
  const foundry = structuredClone(stored);
  edit(foundry);
  const versions = {
    sent: form(built),
    stored,
    file: form(file),
    foundry,
  };
  const got = compareDoc(KEY, String(built.name), versions);
  const all: (Difference | Added)[] = [...got.differences, ...got.added];
  const v: Compared = {
    world: WORLD,
    built: file,
    versions,
    aligned: got.file!,
  };
  return {
    foundry,
    all,
    /** Each of them saved. */
    edits: () => all.map((d) => editOf(d, v)),
  };
}
/** The one difference an edit makes, saved. */
function saving(built: Obj, edit: (doc: Obj) => void, stored?: Obj) {
  const { foundry, edits } = listed(built, edit, built, stored);
  expect(edits()).toHaveLength(1);
  return { got: edits()[0], foundry };
}
function saved(
  built: Obj,
  edit: (doc: Obj) => void,
): { edit: SavedEdit; foundry: Obj } {
  const { got, foundry } = saving(built, edit);
  if ('no' in got) throw new Error(got.no);
  // As the app keeps it.
  return { edit: parseEdits(editsText([got]))[0], foundry };
}
const reach = (feet: string) => (doc: Obj) =>
  void ((activity(doc, 'Burn').range as Obj).value = feet);
const putIn = (part: Obj) => (doc: Obj) =>
  void (((doc.system as Obj).activities as Obj)[String(part._id)] = part);

/** What's still listed once the edits are on the build, sent before or not. */
const leftOver = (
  built: Obj,
  edits: SavedEdit[],
  foundry: Obj,
  file = built,
) => {
  const got = applyEdits(pack(file), edits);
  const { differences, added } = compareDoc(KEY, 'Lamp', {
    sent: form(built),
    stored: form(built),
    file: form(dataOf(got.packs)),
    foundry,
    plain: form(file),
    ...partsHere(got.on, WORLD),
  });
  return {
    aside: got.aside,
    listed: [...differences, ...added].map((d) => [
      d.heading,
      'what' in d ? d.what : '',
    ]),
  };
};
const NOTHING = { aside: [], listed: [] };

describe('a value edited in Foundry', () => {
  it('goes on the build, and nothing else changes there or in the build it was given', () => {
    const { edit, foundry } = saved(lamp(), reach('60'));
    const built = pack(lamp());
    const { packs, aside } = applyEdits(built, [edit]);
    expect(aside).toEqual([]);
    expect(dataOf(packs)).toEqual(lamp([burn('a1', '60'), snuff('a2')]));
    expect(dataOf(built)).toEqual(lamp());
    expect(leftOver(lamp(), [edit], foundry)).toEqual(NOTHING);
  });

  it('is set aside when the build has another value there, and changes nothing', () => {
    const { edit } = saved(lamp(), reach('60'));
    const moved = lamp([burn('a1', '45'), snuff('a2')]);
    const { packs, aside } = applyEdits(pack(moved), [edit]);
    expect(aside).toEqual([edit]);
    expect(dataOf(packs)).toEqual(moved);
  });

  it('follows an activity whose id is another in the next build', () => {
    const { edit } = saved(lamp(), reach('60'));
    const next = lamp([snuff('a1'), burn('a2')]);
    const { packs, aside } = applyEdits(pack(next), [edit]);
    expect(aside).toEqual([]);
    expect([
      rangeOf(dataOf(packs), 'Burn'),
      rangeOf(dataOf(packs), 'Snuff'),
    ]).toEqual(['60', '5']);
  });

  it('is set aside when only its type says which activity it was', () => {
    const { edit } = saved(lamp(), reach('60'));
    const next = lamp([{ ...burn('a1'), name: 'Scorch' }, snuff('a2')]);
    expect(applyEdits(pack(next), [edit]).aside).toEqual([edit]);
  });

  it('of an activity without a name is set aside when that holds something else, unless it is the only one of its type', () => {
    const bare = (at: string, feet: string, dice: number): Obj => {
      const { name: _, ...rest } = burn(at, feet);
      return { ...rest, damage: { parts: [{ number: dice }] } };
    };
    const set = (d: Obj) => void ((activities(d)[0].range as Obj).value = '60');
    const two = (dice: number) =>
      lamp([bare('a1', '10', dice), bare('a2', '20', 1)]);
    const { edit } = saved(two(1), set);
    expect(applyEdits(pack(two(1)), [edit]).aside).toEqual([]);
    expect(applyEdits(pack(two(2)), [edit]).aside).toEqual([edit]);
    const lone = saved(lamp([bare('a1', '10', 1)]), set).edit;
    const next = lamp([bare('a1', '10', 2)]);
    expect(applyEdits(pack(next), [lone]).aside).toEqual([]);
  });

  it('is set aside when its document is gone from the build', () => {
    const { edit } = saved(lamp(), reach('60'));
    expect(
      applyEdits(pack({ ...lamp(), _id: id('Other') }), [edit]).aside,
    ).toEqual([edit]);
  });

  it("isn't taken from a build whose ids aren't Foundry's by position", () => {
    // Sent as a1 and a2; the file has a new activity before them now.
    const file = lamp([snuff('a1'), burn('a2')]);
    const [got] = listed(lamp(), reach('60'), file).edits() as SavedEdit[];
    expect(got.part).toMatchObject([{ id: id('a2'), name: 'Burn' }]);
    expect(got.worlds).toEqual({
      greyhollow: { since: 'first', ids: [id('a1')] },
    });
    expect(rangeOf(dataOf(applyEdits(pack(file), [got]).packs), 'Burn')).toBe(
      '60',
    );
  });
});

describe('a field the exporter writes under an older name', () => {
  it('goes, so what was saved is what is read: a rarity', () => {
    const { edit, foundry } = saved(
      lamp(),
      (d) => void ((d.system as Obj).rarities = ['legendary']),
    );
    expect(
      dataOf(applyEdits(pack(lamp()), [edit]).packs).system,
    ).not.toHaveProperty('rarity');
    expect(leftOver(lamp(), [edit], foundry)).toEqual(NOTHING);
    const common = lamp();
    (common.system as Obj).rarity = 'common';
    expect(applyEdits(pack(common), [edit]).aside).toEqual([edit]);
  });

  it("a creature's Armor Class and speed", () => {
    const wisp = lamp([], {
      name: 'Wisp',
      type: 'npc',
      system: {
        attributes: {
          ac: { calc: 'flat', flat: 14 },
          movement: { walk: '30', units: 'ft' },
        },
      },
    });
    // What it's made of is what the edit stands on, though that keeps its name.
    const harder = structuredClone(wisp);
    ((harder.system as Obj).attributes as { ac: Obj }).ac.flat = 15;
    const armor = saved(
      wisp,
      (d) =>
        void (((d.system as Obj).attributes as { ac: Obj }).ac.override = 16),
    ).edit;
    expect(applyEdits(pack(harder), [armor]).aside).toEqual([armor]);
    for (const change of [
      (a: Obj) => void ((a.ac as Obj).override = 16),
      (a: Obj) => void (((a.movement as Obj).speeds as Obj).walk = '40'),
    ]) {
      const { edit, foundry } = saved(wisp, (d) =>
        change((d.system as Obj).attributes as Obj),
      );
      expect(leftOver(wisp, [edit], foundry)).toEqual(NOTHING);
    }
  });

  it('reads the Armor Class of a creature with a shield back with the shield', () => {
    const guard = lamp([], {
      name: 'Gate Guard',
      type: 'npc',
      system: { attributes: { ac: { calc: 'natural', flat: 14 } } },
      items: [
        { type: 'equipment', name: 'Shield', system: { equipped: true } },
      ],
    });
    const target = structuredClone(guard);
    ((target.system as Obj).attributes as { ac: Obj }).ac.flat = 15;
    const to = fieldsFor('monster', 'ac', {
      record: { ac: [{ ac: 16, from: ['chain shirt', 'shield'] }] },
      built: guard,
      target,
    });
    expect(to?.sets).toEqual([{ path: 'ac.0.ac', was: 16, now: 17 }]);
  });

  it('a value whose holder Foundry emptied', () => {
    const built = lamp([
      { ...burn('a1'), save: { ability: ['dex'], dc: { formula: '13' } } },
    ]);
    const { edit, foundry } = saved(
      built,
      (d) => void (activity(d, 'Burn').save = null),
    );
    // Foundry doesn't take an empty one for none.
    expect(
      activity(dataOf(applyEdits(pack(built), [edit]).packs), 'Burn').save,
    ).toBeNull();
    expect(leftOver(built, [edit], foundry)).toEqual(NOTHING);
  });
});

it('one goes on beside another that adds a part, in either order', () => {
  const edits = [
    saved(lamp(), putIn({ ...burn('gmBlast'), name: 'Blast' })).edit,
    saved(lamp(), reach('60')).edit,
  ];
  for (const all of [edits, edits.toReversed()]) {
    const now = dataOf(applyEdits(pack(lamp()), all).packs);
    expect([rangeOf(now, 'Burn'), rangeOf(now, 'Blast')]).toEqual(['60', '30']);
  }
});

it("a link to the book's own is the same one, whichever compendium it goes to", () => {
  const cast = (at: string, spell: string, where: string): Obj => ({
    _id: id(at),
    type: 'cast',
    name: 'Cast',
    spell: { uuid: `Compendium.${where}.Item.${id(spell)}` },
  });
  const both = (where: string, ...at: [string, string]) =>
    lamp([cast(at[0], 'Spark', where), cast(at[1], 'Gust', where)]);
  const other = `Compendium.dnd5e.spells.Item.${id('Light')}`;
  const { edit } = saved(both('world.spells', 'a1', 'a2'), (d) => {
    (
      ((d.system as Obj).activities as Record<string, Obj>)[id('a2')]
        .spell as Obj
    ).uuid = other;
  });
  // Two by one name, whose ids changed: only what they cast tells them apart.
  const next = both('lamp-pack.spells', 'a2', 'a1');
  const { packs, aside } = applyEdits(pack(next), [edit]);
  expect(aside).toEqual([]);
  expect(
    activities(dataOf(packs))
      .map((a) => [a._id, (a.spell as Obj).uuid])
      .sort(),
  ).toEqual([
    [id('a1'), other],
    [id('a2'), `Compendium.lamp-pack.spells.Item.${id('Spark')}`],
  ]);
});

describe('a part', () => {
  const blast = {
    ...burn('gmBlast'),
    name: 'Blast',
    sort: 200,
    _stats: { createdTime: 1 },
    flags: { theirs: { a: 1 } },
  };

  it('added in Foundry gets an id no build makes, and is no difference any more', () => {
    const { edit, foundry } = saved(lamp(), putIn(blast));
    const now = activity(
      dataOf(applyEdits(pack(lamp()), [edit]).packs),
      'Blast',
    );
    const { _stats: _, flags: __, ...own } = blast;
    expect(isKept(String(now._id))).toBe(true);
    expect(now).toEqual({ ...own, _id: now._id, flags: {} });
    expect(leftOver(lamp(), [edit], foundry)).toEqual(NOTHING);
  });

  it('goes beside another activity by that name and type, and beside one with its id in Foundry', () => {
    const twin = { ...burn('gmTwin', '90') };
    const { edit, foundry } = saved(lamp(), putIn(twin));
    expect(leftOver(lamp(), [edit], foundry)).toEqual(NOTHING);
    // Its id is the next build's for something new.
    const next = lamp([
      burn('a1'),
      snuff('a2'),
      { ...snuff('gmTwin'), name: 'Relight' },
    ]);
    const { packs, aside } = applyEdits(pack(next), [edit]);
    expect(aside).toEqual([]);
    expect(
      activities(dataOf(packs))
        .map((a) => a.name)
        .sort(),
    ).toEqual(['Burn', 'Burn', 'Relight', 'Snuff']);
    expect(
      ((dataOf(packs).system as Obj).activities as Obj)[id('gmTwin')],
    ).toMatchObject({ name: 'Relight' });
  });

  it('is set aside when the file has one like it by then', () => {
    const { edit } = saved(lamp(), putIn(blast));
    const next = lamp([
      burn('a1'),
      snuff('a2'),
      { ...burn('a3'), name: 'Blast' },
    ]);
    expect(applyEdits(pack(next), [edit]).aside).toEqual([edit]);
  });

  it('that names another one added in Foundry waits for that one', () => {
    const glare = { _id: id('gmGlare'), name: 'Glare', type: 'base' };
    const both = (d: Obj) => {
      putIn({ ...blast, effects: [{ _id: glare._id }] })(d);
      (d.effects as Obj[]).push(glare);
    };
    const got = listed(lamp(), both);
    const edits = got.edits() as SavedEdit[];
    const named = edits.find((e) => e.part[0].kind === 'activities')!;
    expect(applyEdits(pack(lamp()), [named]).aside).toEqual([named]);
    expect(leftOver(lamp(), edits, got.foundry)).toEqual(NOTHING);
  });

  it('removed in Foundry goes, unless the file changed it since', () => {
    const { edit, foundry } = saved(
      lamp(),
      (d) => void delete ((d.system as Obj).activities as Obj)[id('a2')],
    );
    expect(leftOver(lamp(), [edit], foundry)).toEqual(NOTHING);
    const next = lamp([
      burn('a1'),
      { ...snuff('a2'), range: { value: '10', units: 'ft' } },
    ]);
    expect(applyEdits(pack(next), [edit]).aside).toEqual([edit]);
  });

  it("an effect made on the item's own sheet names the item, in whichever compendium it goes to", () => {
    const { edit, foundry } = saved(
      lamp(),
      (d) =>
        void (d.effects as Obj[]).push({
          _id: id('gmGlare'),
          name: 'Glare',
          type: 'base',
          origin: `Compendium.world.items.Item.${LAMP}`,
        }),
    );
    const { packs } = applyEdits(pack(lamp()), [edit], {
      item: 'other-book.items',
    });
    expect((dataOf(packs).effects as Obj[]).at(-1)!.origin).toBe(
      `Compendium.other-book.items.Item.${LAMP}`,
    );
    expect((foundry.effects as Obj[]).at(-1)!.origin).toBe(
      `Compendium.world.items.Item.${LAMP}`,
    );
  });

  it("of gear that's a link: only what the link keeps is the file's", () => {
    const FLAG = 'foundry-homebrew-bridge';
    const sword = (keep: string[]): Obj => ({
      _id: id('Sword'),
      name: 'Sword',
      type: 'weapon',
      system: { quantity: 1 },
      flags: {
        [FLAG]: {
          compendiumSource: `Compendium.dnd5e.items.Item.${id('Source')}`,
          keep,
        },
      },
    });
    const guard = (keep: string[] = []) =>
      lamp([], { type: 'npc', items: [sword(keep)] });
    /** As the bridge fills it in. */
    const linked = (keep: string[] = []) => {
      const doc = guard();
      doc.items = [
        {
          ...sword([]),
          system: {
            quantity: 1,
            price: { value: 15 },
            ...(keep.length && { price: { value: 20 } }),
            activities: byId([burn('src')]),
          },
          flags: {},
          _stats: {
            compendiumSource: `Compendium.dnd5e.items.Item.${id('Source')}`,
          },
        },
      ];
      return doc;
    };
    const compare = (edit: (item: Obj) => void) => {
      const foundry = linked();
      edit((foundry.items as Obj[])[0]);
      const versions = {
        sent: linked(),
        stored: linked(),
        file: linked(),
        foundry,
      };
      const { differences, added, file } = compareDoc(KEY, 'Guard', versions);
      const all = [...differences, ...added];
      expect(all).toHaveLength(1);
      return editOf(all[0], {
        world: WORLD,
        built: guard(),
        versions,
        aligned: file!,
      });
    };
    const priced = compare(
      (i) => void ((i.system as Obj).price = { value: 20 }),
    ) as SavedEdit;
    const item = (
      dataOf(applyEdits(pack(guard()), [priced]).packs).items as Obj[]
    )[0];
    expect(item.system).toEqual({ quantity: 1, price: { value: 20 } });
    expect((item.flags as Record<string, Obj>)[FLAG].keep).toEqual([
      'system.price.value',
    ]);
    for (const edit of [
      (i: Obj) => void ((activity(i, 'Burn').range as Obj).value = '60'),
      putIn({ ...burn('gmBlast'), name: 'Blast' }),
    ])
      expect(compare(edit)).toEqual({
        no: "It comes from a compendium's item, so it can't be saved in the app.",
      });
  });
});

describe("what can't be saved", () => {
  it('is long text, and a document that is gone from Foundry or the file', () => {
    expect(
      saving(
        lamp(),
        (d) =>
          void ((d.system as Obj).description = { value: '<p>It shines.</p>' }),
      ).got,
    ).toEqual({
      no: "Description text can't be saved in the app.",
    });
    const gone = (one: { file: Obj | null; foundry: Obj | null }) => {
      const versions = { sent: lamp(), stored: lamp(), ...one };
      const { differences } = compareDoc(KEY, 'Lamp', versions);
      const v = { world: WORLD, built: lamp(), versions, aligned: lamp() };
      return editOf(differences[0], v);
    };
    expect(gone({ file: lamp(), foundry: null })).toEqual({
      no: "A removed document can't be saved in the app.",
    });
    expect(gone({ file: null, foundry: lamp() })).toEqual({
      no: "This isn't in the file any more, so it can't be saved in the app.",
    });
  });

  it.each([
    [
      'a link in a short text',
      (d: Obj) =>
        void (d.name = `Lamp of @UUID[Compendium.world.things.Item.${id('Thing')}]{things}`),
    ],
    [
      'an actor',
      (d: Obj) =>
        void (activity(d, 'Burn').target = {
          affects: { special: `Actor.${id('Bob')}` },
        }),
    ],
    [
      'a part of an actor, deep in a list',
      putIn({
        ...burn('gm'),
        consumption: {
          targets: [{ target: `Actor.${id('Bob')}.Item.${id('Oil')}` }],
        },
      }),
    ],
    [
      'a picture in the folder of the world',
      (d: Obj) => void (d.img = 'worlds/greyhollow/lamp.webp'),
    ],
    ...[
      `@Actor[${id('Bob')}]{Bob}`,
      `@JournalEntry[Rumours]`,
      `@Compendium[world.things.${id('Thing')}]{it}`,
      '<img src="/worlds/greyhollow/lamp.webp">',
      '/worlds/greyhollow/lamp.webp',
      'worlds/grey%20hollow/lamp.webp',
      'worlds/grey hollow/lamp.webp',
    ].map((text): [string, (d: Obj) => void] => [
      text,
      (d) => void (d.img = text),
    ]),
  ])('is a value that names something of a world: %s', (_, edit) => {
    expect(saving(lamp(), edit).got).toEqual({
      no: 'It points at something only this world has.',
    });
  });

  it.each([
    `@UUID[Compendium.lamp-pack.world.Item.${id('Thing')}]{x}`,
    `@UUID[Compendium.dnd5e.items24.Item.${id('Thing')}]{x}`,
    `@Compendium[dnd5e.items24.${id('Thing')}]{x}`,
    'modules/lamp-pack/worlds/far/lamp.webp',
    'https://example.com/worlds/far/lamp.webp',
    'Of other worlds/planes and what is there / was there',
  ])('is not one that anyone has: %s', (text) => {
    expect(saving(lamp(), (d) => void (d.name = text)).got).toHaveProperty(
      'changes',
    );
  });
});

it('a renamed activity is still the one it was, beside another of its type', () => {
  const both = [burn('a1'), { ...burn('a2'), name: 'Scorch' }];
  const { foundry, edits: all } = listed(lamp(both), (d) => {
    activity(d, 'Burn').name = 'Sear';
    activity(d, 'Scorch').name = 'Singe';
  });
  const edits = all() as SavedEdit[];
  expect(edits).toHaveLength(2);
  expect(leftOver(lamp(both), edits, foundry)).toEqual(NOTHING);
});

it("in a world where the part's id is another's, it goes by its name", () => {
  const scorch = (at: string, feet: string) => ({
    ...burn(at, feet),
    name: 'Scorch',
  });
  const { edit } = saved(lamp([burn('a1'), scorch('a2', '30')]), reach('60'));
  // There they were sent the other way round, and the file changed the other one since.
  const there = form(lamp([scorch('a1', '30'), burn('a2')]));
  const got = applyEdits(pack(lamp([burn('a1'), scorch('a2', '45')])), [edit]);
  const { differences } = compareDoc(KEY, 'Lamp', {
    sent: there,
    stored: there,
    file: form(dataOf(got.packs)),
    foundry: there,
    plain: form(lamp([burn('a1'), scorch('a2', '45')])),
    ...partsHere(got.on, { key: 'another', since: 'first' }),
  });
  expect(
    differences.map((d) => [d.heading, d.what, d.file, d.under]).sort(),
  ).toEqual([
    ['Lamp › Burn', 'Range', '60 feet away', 'file'],
    ['Lamp › Scorch', 'Range', '45 feet away', 'file'],
  ]);
});

describe('the list of them', () => {
  const range = (feet: string) => saved(lamp(), reach(feet)).edit;

  it('an edit of the same value takes the place of the earlier one; of another it is beside it', () => {
    const [sixty, ninety] = [range('60'), range('90')];
    expect(changedEdits([sixty], { add: [ninety] })).toEqual([ninety]);
    const rare = saved(
      lamp(),
      (d) => void ((d.system as Obj).rarities = ['legendary']),
    ).edit;
    expect(changedEdits([sixty], { add: [rare] })).toEqual([sixty, rare]);
    expect(changedEdits([sixty, rare], { remove: [sixty.id] })).toEqual([rare]);
  });

  it('two of different activities with the same id in two builds are beside each other', () => {
    const flash = { ...burn('a1'), name: 'Flash' };
    const next = lamp([flash, burn('a2')]);
    const set = (name: string) => (d: Obj) =>
      void ((activity(d, name).range as Obj).value = '90');
    const [other, same] = ['Flash', 'Burn'].map(
      (name) => saved(next, set(name)).edit,
    );
    const first = range('60');
    expect(changedEdits([first], { add: [other] })).toEqual([first, other]);
    expect(changedEdits([first], { add: [same] })).toEqual([same]);
  });

  it("one that is the file's own value again only takes the earlier one away", () => {
    const back = range('60');
    back.changes[0].now = back.changes[0].was;
    expect(changedEdits([range('90')], { add: [back] })).toEqual([]);
  });

  it('one that only names an effect says something', () => {
    const glare = { _id: id('gmGlare'), name: 'Glare', type: 'base' };
    const built = lamp([{ ...burn('a1'), effects: [] }]);
    const got = listed(built, (d) => {
      (d.effects as Obj[]).push(glare);
      activity(d, 'Burn').effects = [{ _id: glare._id }];
    });
    const edits = got.edits() as SavedEdit[];
    expect(changedEdits([], { add: edits })).toHaveLength(2);
    expect(
      leftOver(built, changedEdits([], { add: edits }), got.foundry),
    ).toEqual(NOTHING);
  });

  it('one of more values keeps those a later edit says nothing of', () => {
    const wide = saved(
      lamp(),
      (d) =>
        void Object.assign(activity(d, 'Burn').range as Obj, {
          value: '60',
          units: 'mi',
        }),
    ).edit;
    const next = changedEdits([wide], { add: [range('90')] });
    expect(next.map((e) => e.changes.map((c) => [c.path, c.now]))).toEqual([
      [['range.units', 'mi']],
      [['range.value', '90']],
    ]);
  });

  it('says what adding some came to by what is there after', () => {
    const wide = saved(
      lamp(),
      (d) =>
        void Object.assign(activity(d, 'Burn').range as Obj, {
          value: '60',
          units: 'mi',
        }),
    ).edit;
    const came = (before: SavedEdit[], add: SavedEdit[]) =>
      savedOf(add, before, changedEdits(before, { add }));
    const ninety = { ...range('90'), at: 'later' };
    // What it cuts down of the earlier one is in it now.
    expect(came([wide], [ninety])).toEqual({
      saved: [ninety.id],
      taken: 0,
      cut: 0,
    });
    const back = structuredClone(ninety);
    back.changes[0].now = back.changes[0].was;
    expect(came([range('60')], [back])).toEqual({
      saved: [],
      taken: 1,
      cut: 0,
    });
    // The same id as the one it took out.
    expect(back.id).toBe(range('60').id);
    expect(came([wide], [back])).toEqual({ saved: [], taken: 0, cut: 1 });
  });

  it('one set aside has the same reason alone and in the note of several', () => {
    const glare = { _id: id('gmGlare'), name: 'Glare', type: 'base' };
    const [effect, button] = listed(
      lamp([{ ...burn('a1'), effects: [] }]),
      (d) => {
        (d.effects as Obj[]).push(glare);
        activity(d, 'Burn').effects = [{ _id: glare._id }];
      },
    )
      .edits()
      .toSorted(
        (a, b) =>
          Number(!!(a as SavedEdit).needs) - Number(!!(b as SavedEdit).needs),
      ) as SavedEdit[];
    const sixty = { ...range('60'), heading: 'Lamp › Sixty' };
    const other = {
      ...button,
      heading: 'Lamp › Other',
      needs: ['keptOther0000000'],
    };
    /** Saved, but set aside for the lack of the effect itself. */
    const between = {
      ...effect,
      heading: 'Lamp › Between',
      part: [{ ...effect.part[0], id: other.needs[0] }],
      needs: button.needs,
    };
    const LACKS = "needs something that isn't saved in the app any more";
    const all = [sixty, button, other, between];
    expect(all.map((e) => whyAside(e, all).includes(LACKS))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    const note = asideNote(all, all);
    const [outdated, lacking] = note.split('These were saved');
    expect(outdated).toMatch(/^The file has changed.*Sixty[^,]*\. $/);
    for (const name of ['Lamp (', 'Other', 'Between'])
      expect(lacking).toContain(name);
    // With the effect there, it's the file.
    expect(whyAside(button, [button, effect])).toContain('the file changed');
    expect([asideNote([], []), asideNote([sixty], all)]).toEqual([
      '',
      outdated.trim(),
    ]);
  });

  it('removing a part takes away the edits of it', () => {
    const gone = saved(
      lamp(),
      (d) => void delete ((d.system as Obj).activities as Obj)[id('a1')],
    ).edit;
    expect(changedEdits([range('60')], { add: [gone] })).toEqual([gone]);
  });

  it.each(['', '{}', '{"version":1,"edits":[{"id":"x"}]}'])(
    "isn't read when it's damaged: %s",
    (text) => {
      expect(() => parseEdits(text)).toThrow();
    },
  );

  it.each<[string, (e: Obj) => void]>([
    ['marks', (e) => void (e.marks = [5])],
    ['marks', (e) => void (e.marks = [[null]])],
    ['marks', (e) => void delete (e.marks as Obj[][])[0][0].holds],
    ['needs', (e) => void (e.needs = 5)],
    ['needs', (e) => void (e.needs = [5])],
    ['part', (e) => void ((e.part as Obj[])[0].kind = 'spells')],
    ['part', (e) => void delete (e.part as Obj[])[0].name],
    ['changes', (e) => void (e.changes = [{ path: '', now: 5 }])],
    ['changes', (e) => void (e.changes = [])],
  ])("one whose %s can't be used is neither read nor taken: %s", (_, harm) => {
    const edit = structuredClone(range('60'));
    expect(isChange({ add: [edit], remove: ['x'] })).toBe(true);
    harm(edit as unknown as Obj);
    expect(isChange({ add: [edit] })).toBe(false);
    expect(() => parseEdits(editsText([edit]))).toThrow();
  });
});

describe('taking back what an update did to the list', () => {
  const at = (n: number) => `2026-12-28T10:00:0${n}Z`;
  const one = (id: string, n: number, ...fields: [string, string][]) =>
    ({
      id,
      at: at(n),
      doc: KEY,
      part: [],
      worlds: {},
      heading: 'Lamp',
      what: 'Range',
      value: '',
      changes: fields.map(([path, now]) => ({ path, was: '1', now })),
      marks: [],
    }) as SavedEdit;
  const wide = one('wide', 1, ['value', '60'], ['units', 'mi']);
  const other = one('other', 1, ['price', '5']);
  const before = [wide, other];
  /** The update at 3 that added these at 2: what it did, and the list after it. */
  const updated = (...add: SavedEdit[]) => {
    const after = changedEdits(before, { add });
    // As the undo file keeps it.
    const done = JSON.parse(JSON.stringify(editsDone(add, before, after)));
    return { after, undo: { at: at(3), ...done } as EditsUndo };
  };

  it.each([
    ['took the place of', one('new', 2, ['value', '90'], ['units', 'ft'])],
    [
      'took the place of, by the same id',
      one('wide', 2, ['value', '90'], ['units', 'ft']),
    ],
    ['cut', one('new', 2, ['value', '90'])],
    ['took away', one('new', 2, ['value', '1'], ['units', '1'])],
    ['cut, saving none', one('new', 2, ['value', '1'])],
  ])(
    'has one it %s as it was, in its place, and again when done twice',
    (_, next) => {
      const { after, undo } = updated(next);
      expect(after).not.toEqual(before);
      const got = undoneEdits(after, undo);
      expect(got.edits).toEqual(before);
      expect(got.back).toBe(1);
      expect(undoneEdits(got.edits, undo)).toEqual({
        edits: before,
        out: 0,
        back: 0,
        stayed: 0,
      });
      // Moved to the world's own id meanwhile, it's the same edit.
      const moved = after.map((e) => ({
        ...e,
        worlds: { uid: { since: '', ids: [] } },
      }));
      expect(undoneEdits(moved, undo).edits).toHaveLength(2);
      expect(undoneEdits(moved, undo).back).toBe(1);
    },
  );

  it('leaves those of a document that stays, and takes back the others', () => {
    const next = {
      ...one('new', 2, ['value', '90'], ['units', 'ft']),
      doc: 'x|2',
    };
    const { after, undo } = updated(one('wide', 2, ['value', '90']), next);
    const { edits, ...did } = undoneEdits(after, { ...undo, stay: [KEY] });
    expect(edits).toEqual(after.filter((e) => e.id !== 'new'));
    expect(did).toEqual({ out: 1, back: 0, stayed: 1 });
  });

  it('puts nothing back over one that was removed, cut or saved again since', () => {
    const { after, undo } = updated(
      one('new', 2, ['value', '90'], ['units', 'ft']),
    );
    for (const change of [
      { remove: ['new'] },
      { add: [one('new', 4, ['value', '90'], ['units', 'ft'])] },
      { add: [one('later', 4, ['units', 'yd'])] },
    ]) {
      const now = changedEdits(after, change);
      expect(undoneEdits(now, undo)).toMatchObject({
        edits: now,
        out: 0,
        back: 0,
      });
    }
    // The same for one it only took away.
    const taken = updated(one('new', 2, ['value', '1'], ['units', '1']));
    const now = [...taken.after, one('later', 4, ['units', 'yd'])];
    expect(undoneEdits(now, taken.undo).edits).toEqual(now);
  });
});

describe('versionHash', () => {
  const row = {
    id: 'item|Lamp',
    hash: 'abc',
    records: ['r1'],
    docs: [KEY],
  } as unknown as SendRow;

  it('is the same as before without an edit of the row', () => {
    const before = valueHash(['abc', null]);
    const other = {
      ...saved(lamp(), reach('60')).edit,
      doc: `item|${id('Other')}`,
      row: 'item|Other',
    };
    expect(versionHash(row, emptyOverlay())).toBe(before);
    expect(versionHash(row, emptyOverlay(), [])).toBe(before);
    expect(versionHash(row, emptyOverlay(), [other])).toBe(before);
  });

  it('is another with one, and with another value, and for the entry one of a shared document was saved from', () => {
    const edit = saved(lamp(), reach('60')).edit;
    const shared = { ...edit, doc: `item|${id('Shared')}`, row: row.id };
    const hashes = [
      [],
      [edit],
      [saved(lamp(), reach('90')).edit],
      [shared],
    ].map((e) => versionHash(row, emptyOverlay(), e));
    expect(new Set(hashes).size).toBe(4);
    // Not when it was saved.
    expect(versionHash(row, emptyOverlay(), [{ ...edit, at: 'later' }])).toBe(
      hashes[1],
    );
  });
});
