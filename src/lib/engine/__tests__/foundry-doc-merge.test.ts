/**
 * engine/foundry/doc-merge.ts and doc-units.ts: what differs between the file
 * and Foundry and who changed it, and taking only what's picked. A difference
 * that isn't listed is written unseen; an edit listed as the file's is lost.
 */
import { describe, expect, it } from 'vitest';
import { isObj, type Obj } from '../../util.ts';
import {
  compareDoc,
  takeUnits,
  type Difference,
  type Versions,
} from '../foundry/doc-merge.ts';
import { partsIn } from '../foundry/doc-parts.ts';
import { shownUnit, valueAt } from '../foundry/doc-units.ts';

const SCALD = 'scaldactivity001';
const SHADE = 'shadeactivity002';
const EXTRA = 'extraactivity003';
const GLOW = 'gloweffect000001';
const FANG = 'fangitem00000001';
const DOC = 'item|lanternitem00001';

/** `doc` with values set by path; undefined takes the field away. */
function set(doc: Obj, values: Obj): Obj {
  const out = structuredClone(doc);
  for (const [path, value] of Object.entries(values)) {
    const keys = path.split('.');
    const last = keys.pop()!;
    let at = out;
    for (const k of keys) at = (at[k] ??= {}) as Obj;
    if (value === undefined) delete at[last];
    else at[last] = structuredClone(value);
  }
  return out;
}

const scald: Obj = {
  _id: SCALD,
  type: 'save',
  name: 'Scald',
  sort: 0,
  save: { ability: ['dex'], dc: { calculation: '', formula: '13' } },
  damage: {
    onSave: 'half',
    parts: [{ number: 2, denomination: 6, bonus: '', types: ['fire'] }],
  },
  range: { value: '30', units: 'ft' },
  effects: [{ _id: GLOW }],
};
const shade: Obj = { _id: SHADE, type: 'utility', name: 'Shade', effects: [] };
const glow: Obj = {
  _id: GLOW,
  type: 'base',
  name: 'Glow',
  transfer: true,
  disabled: false,
  system: {
    changes: [{ key: 'system.attributes.ac.bonus', type: 'add', value: '1' }],
  },
};
const lantern: Obj = {
  _id: 'lanternitem00001',
  name: 'Tide Lantern',
  type: 'equipment',
  img: 'icons/lantern.webp',
  sort: 0,
  folder: null,
  ownership: { default: 0 },
  _stats: { systemVersion: '6.1.2' },
  flags: {},
  effects: [glow],
  system: {
    description: { value: '<p>It smells of the sea.</p>', chat: '' },
    uses: {
      max: '3',
      spent: 0,
      recovery: [{ period: 'dawn', type: 'recoverAll' }],
    },
    price: { value: 10, denomination: 'gp' },
    properties: ['mgc'],
    activities: { [SCALD]: scald },
  },
};
const bite: Obj = {
  _id: EXTRA,
  type: 'attack',
  attack: { bonus: '', type: { value: 'melee' } },
  range: { value: '5', units: 'ft' },
};
const crab: Obj = {
  _id: 'crabactor0000001',
  name: 'Lamp Crab',
  type: 'npc',
  items: [
    {
      _id: FANG,
      name: 'Dagger',
      type: 'weapon',
      _stats: {
        compendiumSource: 'Compendium.reef.gear.Item.daggeritem000001',
      },
      system: {
        damage: { base: { number: 1, denomination: 4, types: ['piercing'] } },
        weight: { value: 1, units: 'lb' },
        activities: { [EXTRA]: bite },
      },
    },
  ],
  effects: [],
  system: {},
};

const all = (doc: Obj, more: Partial<Versions> = {}): Versions => ({
  sent: doc,
  stored: doc,
  file: doc,
  foundry: doc,
  ...more,
});
const compare = (v: Versions) => compareDoc(DOC, 'Tide Lantern', v);
const list = (v: Versions) =>
  compare(v).differences.map((d) => [d.heading, d.what, d.under, d.pick]);
const only = (v: Versions): Difference => {
  const { differences } = compare(v);
  expect(differences.map((d) => d.what)).toHaveLength(1);
  return differences[0];
};

const CHARGES = 'system.uses.max';
const SCALDS = `system.activities.${SCALD}`;
const RANGE = `${SCALDS}.range.value`;
const TEXT = 'system.description.value';
const parts = (...acts: Obj[]) =>
  Object.fromEntries(acts.map((a) => [a._id, a]));
const acts = (...a: Obj[]) =>
  set(lantern, { 'system.activities': parts(...a) });

describe('who changed a value', () => {
  const four = set(lantern, { [CHARGES]: '4' });
  const five = set(lantern, { [CHARGES]: '5' });

  it('the file: listed under it, and picked', () => {
    expect(only(all(lantern, { file: four }))).toEqual({
      id: `${DOC}|uses`,
      doc: DOC,
      part: [],
      heading: 'Tide Lantern',
      what: 'Charges',
      under: 'file',
      pick: 'file',
      paths: [CHARGES],
      foundry: '3, all back at dawn',
      file: '4, all back at dawn',
      prose: false,
    });
  });

  it('Foundry: listed under it, and kept', () => {
    expect(list(all(lantern, { foundry: five }))).toEqual([
      ['Tide Lantern', 'Charges', 'foundry', 'foundry'],
    ]);
  });

  it("both: Foundry's is picked", () => {
    expect(list(all(lantern, { file: four, foundry: five }))).toEqual([
      ['Tide Lantern', 'Charges', 'both', 'foundry'],
    ]);
  });

  it('the same change in both, or none: nothing', () => {
    expect(list(all(lantern))).toEqual([]);
    expect(list(all(lantern, { file: four, foundry: four }))).toEqual([]);
  });

  it('no copy of the last send: every difference, and nothing picked', () => {
    const v = {
      sent: null,
      stored: null,
      file: set(four, { [`${SCALDS}._id`]: SCALD }),
      foundry: set(acts(scald, shade), { effects: [] }),
    };
    expect(list(v)).toEqual([
      ['Tide Lantern', 'Charges', 'unknown', null],
      ['Tide Lantern › Shade', 'Not in this file', 'unknown', null],
      ['Tide Lantern › Glow', 'Not in Foundry', 'unknown', null],
    ]);
  });

  it("without how Foundry stored it, compares Foundry's with what went", () => {
    const v = all(lantern, { stored: null });
    expect(list({ ...v, file: four })[0][2]).toBe('file');
    expect(list({ ...v, foundry: five })[0][2]).toBe('foundry');
  });

  it('two people changing different values of one thing is one difference', () => {
    const d = only(
      all(lantern, {
        file: four,
        foundry: set(lantern, { 'system.uses.recovery': [] }),
      }),
    );
    expect([d.under, d.paths]).toEqual([
      'both',
      [CHARGES, 'system.uses.recovery'],
    ]);
  });
});

describe('parts and whole documents', () => {
  const two = acts(scald, shade);
  const edited = acts(scald, { ...shade, name: 'Shade (GM)' });
  const hidden = { ...shade, img: 'icons/shade.webp' };

  it('new in the file', () => {
    const d = only(all(lantern, { file: two }));
    expect([d.heading, d.what, d.under, d.pick]).toEqual([
      'Tide Lantern › Shade',
      'New',
      'file',
      'file',
    ]);
    expect([d.paths, d.foundry]).toEqual([[], null]);
    expect(d.file).not.toBeNull();
    const none = { sent: null, stored: null, foundry: null };
    expect(list({ ...none, file: lantern })).toEqual([
      ['Tide Lantern', 'New', 'file', 'file'],
    ]);
    const feature = { name: 'Ebb', type: 'feat', system: {} };
    expect(only({ ...none, file: feature }).what).toBe('New feature');
  });

  it('added in Foundry: nothing', () => {
    expect(list(all(lantern, { foundry: two }))).toEqual([]);
    const none = { sent: null, stored: null, file: null };
    expect(list({ ...none, foundry: lantern })).toEqual([]);
  });

  it('gone from the file: a part goes, a document stays', () => {
    const gone = 'Not in this file any more';
    expect(list(all(two, { file: lantern }))).toEqual([
      ['Tide Lantern › Shade', gone, 'file', 'file'],
    ]);
    expect(list(all(two, { file: null }))).toEqual([
      ['Tide Lantern', gone, 'file', 'foundry'],
    ]);
  });

  it('gone from the file and edited in Foundry: it stays', () => {
    const gone = 'Not in this file any more';
    expect(list(all(two, { file: lantern, foundry: edited }))).toEqual([
      ['Tide Lantern › Shade (GM)', gone, 'both', 'foundry'],
    ]);
    // The edit is in a part of it.
    expect(list(all(two, { file: null, foundry: edited }))).toEqual([
      ['Tide Lantern', gone, 'both', 'foundry'],
    ]);
  });

  it('removed in Foundry: it stays removed', () => {
    const removed = 'Removed in Foundry';
    expect(list(all(two, { foundry: lantern }))).toEqual([
      ['Tide Lantern › Shade', removed, 'foundry', 'foundry'],
    ]);
    expect(
      list(all(two, { foundry: lantern, file: acts(scald, hidden) })),
    ).toEqual([['Tide Lantern › Shade', removed, 'both', 'foundry']]);
    expect(list(all(two, { foundry: null }))).toEqual([
      ['Tide Lantern', removed, 'foundry', 'foundry'],
    ]);
    expect(list(all(two, { foundry: null, file: null }))).toEqual([]);
  });

  it("one Foundry never stored wasn't removed there", () => {
    const v = all(two, { stored: lantern, foundry: lantern });
    expect(list(v)).toEqual([]);
    expect(list({ ...v, file: acts(scald, hidden) })).toEqual([
      ['Tide Lantern › Shade', 'New', 'file', 'file'],
    ]);
  });

  it('two activities that swapped ids keep their own edits', () => {
    const foundry = set(two, { [RANGE]: '60' });
    const file = acts(
      { ...shade, _id: SCALD, description: { chatFlavor: 'Dark!' } },
      { ...scald, _id: SHADE },
    );
    const { differences, file: aligned } = compare(all(two, { file, foundry }));
    expect(differences.map((d) => [d.heading, d.what, d.under])).toEqual([
      ['Tide Lantern › Scald', 'Range', 'foundry'],
      ['Tide Lantern › Shade', 'Chat note', 'file'],
    ]);
    const out = takeUnits(
      foundry,
      aligned!,
      differences.filter((d) => d.pick === 'file'),
    );
    expect(out).toEqual(
      set(foundry, {
        [`system.activities.${SHADE}.description.chatFlavor`]: 'Dark!',
      }),
    );
  });

  it("an edited one isn't taken for the copy a GM made of it first", () => {
    const foundry = acts(set(scald, { 'range.value': '60' }), {
      ...scald,
      _id: EXTRA,
    });
    const { part, what, under } = only(all(lantern, { foundry }));
    expect([part, what, under]).toEqual([
      [{ kind: 'activities', id: SCALD }],
      'Range',
      'foundry',
    ]);
  });

  it("the file's new part and a GM's own aren't one, whatever they are", () => {
    // Every effect is of one type, and so is nearly every trait.
    const trait = (_id: string, name: string, system: Obj): Obj => ({
      _id,
      name,
      type: 'feat',
      system,
    });
    const snap = trait(SHADE, 'Snap', {
      uses: { max: '1' },
      activities: { [EXTRA]: bite },
    });
    const aura = trait(GLOW, 'House Rule Aura', { activities: {} });
    const own = crab.items as Obj[];
    const creature = all(crab, {
      file: { ...crab, items: [...own, snap] },
      foundry: { ...crab, items: [...own, aura] },
    });
    const effect = (_id: string, name: string): Obj => ({
      _id,
      name,
      type: 'base',
      transfer: true,
    });
    const effects = all(lantern, {
      file: { ...lantern, effects: [glow, effect(SHADE, 'Tide Ward')] },
      foundry: { ...lantern, effects: [glow, effect(EXTRA, 'Blessed')] },
    });
    const save = (_id: string, name: string) => ({ ...scald, _id, name });
    const activities = all(lantern, {
      file: acts(scald, save(SHADE, 'Fire Breath')),
      foundry: acts(scald, save(EXTRA, 'Poison Cloud')),
    });
    for (const [v, name, id] of [
      [creature, 'Snap', GLOW],
      [effects, 'Tide Ward', EXTRA],
      [activities, 'Fire Breath', EXTRA],
    ] as const) {
      const { differences, file } = compare(v);
      expect(
        differences.map((d) => [d.heading, d.under, d.pick, d.paths]),
      ).toEqual([[`Tide Lantern › ${name}`, 'file', 'file', []]]);
      const out = takeUnits(v.foundry!, file!, differences);
      const find = (doc: Obj) => partsIn(doc).find((p) => p.id === id);
      expect(find(out)).toEqual(find(v.foundry!));
      expect(partsIn(out)).toHaveLength(partsIn(v.foundry!).length + 1);
    }
  });

  it("one deleted in Foundry isn't taken for a GM's own of its type", () => {
    const frost = { ...scald, _id: EXTRA, name: 'Frost' };
    const foundry = acts(frost);
    const file = set(lantern, { [RANGE]: '60' });
    const { differences, file: from } = compare(
      all(lantern, { file, foundry }),
    );
    expect(differences.map((d) => [d.heading, d.what, d.pick])).toEqual([
      ['Tide Lantern › Scald', 'Removed in Foundry', 'foundry'],
    ]);
    const picked = differences.filter((d) => d.pick === 'file');
    expect(takeUnits(foundry, from!, picked)).toEqual(foundry);
  });

  it('what both added stays two, an item with its parts too', () => {
    const trait = (activities: Obj, more: Obj): Obj => ({
      _id: SHADE,
      name: 'Snap',
      type: 'feat',
      system: { activities, ...more },
    });
    const own = crab.items as Obj[];
    const theirs = trait({ [SCALD]: scald }, {});
    const v = all(crab, {
      file: {
        ...crab,
        items: [...own, trait({ [EXTRA]: bite }, { uses: { max: '1' } })],
      },
      foundry: { ...crab, items: [...own, theirs] },
    });
    const { differences, file } = compare(v);
    expect(differences.map((d) => [d.what, d.under, d.pick])).toEqual([
      ['New feature', 'file', 'file'],
    ]);
    const items = takeUnits(v.foundry!, file!, differences).items as Obj[];
    expect(items.slice(0, 2)).toEqual([...own, theirs]);
    expect(items).toHaveLength(3);
  });
});

describe("what isn't anyone's edit", () => {
  it('text Foundry tidied when storing', () => {
    const wrote =
      '<p>a &nbsp;&amp; b<ul><li>One<li>Two</ul><hr/>' +
      "<b onclick='x()' class='hot'>c</b><script>1</script>";
    const kept =
      '<p>a \u00a0&amp; b</p><ul><li>One</li><li>Two</li></ul><hr>' +
      '<b class="hot">c</b>';
    const sent = set(lantern, { [TEXT]: wrote });
    const foundry = set(lantern, { [TEXT]: kept });
    expect(list({ sent, stored: foundry, file: sent, foundry })).toEqual([]);
    expect(list({ sent, stored: null, file: sent, foundry })).toEqual([]);
    expect(list({ sent: null, stored: null, file: sent, foundry })).toEqual([]);
    const file = set(lantern, { [TEXT]: `${wrote}!` });
    expect(list({ sent, stored: foundry, file, foundry })).toEqual([
      ['Tide Lantern', 'Description', 'file', 'file'],
    ]);
  });

  it('stamps, order, permissions and folder, however deep', () => {
    const odd = (n: number) => ({
      _stats: { modifiedTime: n },
      sort: n,
      ownership: { default: n },
      folder: `folder${n}`,
    });
    const doc = (n: number) =>
      set(crab, {
        ...odd(n),
        items: (crab.items as Obj[]).map((i) => ({
          ...i,
          ...odd(n),
          _stats: { ...(i._stats as Obj), modifiedTime: n },
          system: {
            ...(i.system as Obj),
            activities: { [EXTRA]: { ...bite, sort: n } },
          },
        })),
      });
    const v = { sent: doc(1), stored: doc(2), file: doc(3), foundry: doc(4) };
    expect(list(v)).toEqual([]);
    expect(list({ ...v, sent: null, stored: null })).toEqual([]);
  });

  it('what Foundry fills in when it stores one', () => {
    const token = 'prototypeToken.texture.src';
    const sent = set(crab, { [token]: 'icons/none.svg' });
    const stored = set(crab, { [token]: 'icons/npc.svg' });
    expect(list({ sent, stored, file: sent, foundry: stored })).toEqual([]);
    // Nor is it written along with a change to the same field's neighbour.
    const text = { 'prototypeToken.name': 'Crab' };
    const d = only({
      sent,
      stored,
      file: set(sent, text),
      foundry: stored,
    });
    expect(d.paths).toEqual(['prototypeToken.name']);
  });

  it('no value, however it is written', () => {
    const v = (value: unknown) => set(lantern, { 'system.attunement': value });
    expect(
      list({
        sent: v(''),
        stored: v(null),
        file: v(undefined),
        foundry: v(''),
      }),
    ).toEqual([]);
  });

  it("another module's flags are neither listed nor lost", () => {
    const flags = { 'lamp-lights': { on: true }, dnd5e: { seen: true } };
    const foundry = set(lantern, { flags });
    const file = set(lantern, { [CHARGES]: '4', 'flags.other-mod': { a: 1 } });
    const { differences, file: from } = compare(
      all(lantern, { file, foundry }),
    );
    // The game system's own are listed.
    expect(differences.map((d) => d.what)).toEqual([
      'flags.dnd5e.seen',
      'Charges',
    ]);
    const out = takeUnits(foundry, from!, differences);
    expect(out.flags).toEqual({ 'lamp-lights': { on: true }, dnd5e: {} });
    expect((out.system as Obj).uses).toEqual((file.system as Obj).uses);
  });

  it("our own flag's exporter version is neither listed nor written", () => {
    const flag = (exporter: string, name: string) =>
      set(lantern, {
        'flags.foundry-homebrew-bridge': { exporter, name },
      });
    const foundry = flag('item@1', 'Lamp');
    expect(list(all(foundry, { file: flag('item@2', 'Lamp') }))).toEqual([]);
    const { differences, file } = compare(
      all(foundry, { file: flag('item@2', 'Light') }),
    );
    expect(takeUnits(foundry, file!, differences)).toEqual(
      flag('item@1', 'Light'),
    );
  });

  it("an id made from its holder's", () => {
    const summon = (_id: string, profile: string, uuid = 'Actor.a') =>
      set(shade, { _id, profiles: [{ _id: profile, uuid }] });
    const was = acts(scald, summon(SHADE, 'profileofshade01'));
    const file = acts(scald, summon(EXTRA, 'profileofextra01'));
    expect(list(all(was, { file }))).toEqual([]);
    // One that names a part counts.
    const foundry = set(was, { [`${SCALDS}.effects`]: [{ _id: SHADE }] });
    expect(list(all(was, { foundry }))).toHaveLength(1);
  });
});

it("a part only Foundry has is no difference, but told apart; not one a creature's gear got from its compendium", () => {
  const theirs = { ...scald, _id: EXTRA, name: 'Blast' };
  const has = (doc: Obj, path: string) =>
    set(doc, { [`${path}system.activities.${EXTRA}`]: theirs });
  const crab: Obj = {
    _id: 'crabactor0000001',
    type: 'npc',
    system: {},
    items: [
      {
        ...lantern,
        _stats: { compendiumSource: 'Compendium.reef.gear.Item.x' },
      },
    ],
  };
  const look = (sent: Obj, stored: Obj, foundry: Obj) => {
    const got = compareDoc(DOC, 'It', { sent, stored, file: sent, foundry });
    expect(got.differences).toEqual([]);
    return got.added.map((a) => [a.id, a.heading]);
  };
  expect(look(lantern, lantern, has(lantern, ''))).toEqual([
    [`${DOC}|activities:${EXTRA}|`, 'It › Blast'],
  ]);
  const gear = has(crab, 'items.0.');
  expect(look(crab, crab, gear)).toHaveLength(1);
  expect(look(crab, gear, gear)).toEqual([]);
});

describe("what dnd5e doesn't use", () => {
  const BUTTON = `${SCALDS}.activation`;
  const spell = set(lantern, {
    type: 'spell',
    [`${BUTTON}.type`]: 'action',
    [`${BUTTON}.override`]: false,
  });
  const listed = (sent: Obj, change: Obj) =>
    list(all(sent, { file: set(sent, change) }));
  const bonus = { [`${BUTTON}.type`]: 'bonus' };

  it.each([
    ['activation.type', 'action', 'bonus'],
    ['duration.concentration', false, true],
    ['range.value', '30', '60'],
    ['target.template.size', '20', '30'],
    ['target.affects.count', '1', '2'],
  ])(
    "isn't listed for a spell's button, which goes by the spell: %s",
    (path, was, now) => {
      const [own] = path.split('.');
      const sent = set(spell, {
        [`${SCALDS}.${own}.override`]: false,
        [`${SCALDS}.${path}`]: was,
      });
      expect(listed(sent, { [`${SCALDS}.${path}`]: now })).toEqual([]);
    },
  );

  it("is listed for what's the button's own: whether it asks to place the area", () => {
    const sent = set(spell, {
      [`${SCALDS}.target`]: { override: false, prompt: true },
    });
    const foundry = set(sent, { [`${SCALDS}.target.prompt`]: false });
    expect(list(all(sent, { foundry }))).toEqual([
      ['Tide Lantern', 'Placing the area', 'foundry', 'foundry'],
    ]);
  });

  it.each<[string, Obj, Obj]>([
    [
      'one that has its own',
      set(spell, { [`${BUTTON}.override`]: true }),
      bonus,
    ],
    [
      'one that gets its own',
      spell,
      { ...bonus, [`${BUTTON}.override`]: true },
    ],
    [
      'one an enchantment brings',
      set(spell, { 'flags.dnd5e.riders.activity': [SCALD] }),
      bonus,
    ],
    ["another thing's", set(spell, { type: 'equipment' }), bonus],
  ])('is listed for %s', (_what, sent, change) => {
    expect(listed(sent, change)).toEqual([
      ['Tide Lantern', 'Activation', 'file', 'file'],
    ]);
  });

  it('is a flat Armor Class once another is set over it', () => {
    const AC = 'system.attributes.ac';
    const both = set(crab, { [`${AC}.flat`]: 12, [`${AC}.override`]: 12 });
    const flat = { [`${AC}.flat`]: 15 };
    expect(listed(both, flat)).toEqual([]);
    const natural = set(both, { [`${AC}.override`]: null });
    expect(listed(natural, flat)).toHaveLength(1);
  });
});

describe('gear on a creature', () => {
  const DAMAGE = 'items.0.system.damage.base.denomination';
  const with6 = set(crab, { [DAMAGE]: 6 });

  it('newer gear on a creature is listed under file, not foundry', () => {
    // Its compendium item is looked up now for both of these.
    const v = { sent: with6, stored: crab, file: with6, foundry: crab };
    expect(compareDoc('monster|c', 'Lamp Crab', v).differences).toMatchObject([
      {
        heading: 'Lamp Crab › Dagger',
        what: 'Damage',
        under: 'file',
        foundry: '1d4 piercing',
        file: '1d6 piercing',
      },
    ]);
  });

  it("what it brought that wasn't sent is no edit", () => {
    const bare = set(crab, {
      'items.0.system': { weight: { value: 1, units: 'lb' } },
    });
    const v = { sent: bare, stored: crab, file: crab, foundry: crab };
    expect(list(v)).toEqual([]);
    const RANGED = `items.0.system.activities.${EXTRA}.range.value`;
    expect(list({ ...v, foundry: set(crab, { [RANGED]: '10' }) })).toEqual([
      ['Tide Lantern › Dagger', 'Range', 'foundry', 'foundry'],
    ]);
  });

  it("an item of the file's own that Foundry filled in isn't newer gear", () => {
    const own = set(crab, { 'items.0._stats': {} });
    const stored = set(own, { 'items.0.system.identifier': 'dagger' });
    expect(list({ sent: own, stored, file: own, foundry: stored })).toEqual([]);
  });
});

describe('what is shown', () => {
  it('a field with no words is listed by its path', () => {
    const foundry = set(lantern, { 'system.cover': 0.5 });
    expect(only(all(lantern, { foundry }))).toMatchObject({
      what: 'system.cover',
      paths: ['system.cover'],
      foundry: '0.5',
      file: null,
    });
  });

  it("a link into another document whose part's id changed is listed", () => {
    const table = (page: string): Obj => ({
      type: 'base',
      results: [
        {
          _id: EXTRA,
          type: 'document',
          name: 'The Tide',
          documentUuid: `Compendium.world.cards.JournalEntry.j.JournalEntryPage.${page}`,
        },
      ],
    });
    const v = all(table(SHADE), { file: table(SCALD) });
    expect(only(v)).toMatchObject({
      heading: 'Tide Lantern › The Tide',
      what: 'Link',
      under: 'file',
    });
  });

  it('a picked image is listed', () => {
    const file = set(lantern, { img: 'icons/other.webp' });
    expect(only(all(lantern, { file }))).toMatchObject({
      what: 'Icon',
      paths: ['img'],
      foundry: 'icons/lantern.webp',
      file: 'icons/other.webp',
    });
  });

  it('a change its words leave out is said as it is', () => {
    const DAMAGE = `${SCALDS}.damage`;
    const three = [{ number: 3, denomination: 6, bonus: '', types: ['fire'] }];
    const file = set(lantern, {
      [`${DAMAGE}.parts`]: three,
      [`${DAMAGE}.onSave`]: 'none',
    });
    expect(only(all(lantern, { file }))).toMatchObject({
      what: 'Damage',
      foundry: '2d6 fire; damage.onSave: half',
      file: '3d6 fire; damage.onSave: none',
    });
    // Inside a list too.
    const scaled = [{ ...three[0], scaling: { number: 1 } }];
    expect(
      only(
        all(lantern, { file: set(lantern, { [`${DAMAGE}.parts`]: scaled }) }),
      ),
    ).toMatchObject({
      foundry: '2d6 fire',
      file: '3d6 fire; damage.parts.0.scaling.number: 1',
    });
    const none = set(lantern, { [`${DAMAGE}.onSave`]: 'none' });
    expect(only(all(lantern, { file: none }))).toMatchObject({
      foundry: '2d6 fire; damage.onSave: half',
      file: '2d6 fire; damage.onSave: none',
    });
  });

  it('a description as text, or as it is when only its marks differ', () => {
    const file = set(lantern, { [TEXT]: '<p>It smells of <b>tar</b>.</p>' });
    expect(only(all(lantern, { file }))).toMatchObject({
      what: 'Description',
      prose: true,
      foundry: 'It smells of the sea.',
      file: 'It smells of tar.',
    });
    const bold = set(lantern, {
      [TEXT]: '<p>It smells of <b>the sea.</b></p>',
    });
    expect(only(all(lantern, { file: bold })).file).toBe(
      '<p>It smells of <b>the sea.</b></p>',
    );
  });

  const said = (d: Difference) => [d.foundry, d.file];
  const damage = (...parts: Obj[]) =>
    set(lantern, { [`${SCALDS}.damage.parts`]: parts });
  const fire = { number: 2, denomination: 6, bonus: '', types: ['fire'] };
  const cold = { number: 1, denomination: 4, types: ['cold'] };

  it('a list that grew says what its words leave out', () => {
    const file = damage({ ...fire, scaling: { number: 1 } }, cold);
    expect(said(only(all(lantern, { file })))).toEqual([
      '2d6 fire',
      '2d6 fire + 1d4 cold; damage.parts.0.scaling.number: 1',
    ]);
    const cost = (...targets: Obj[]) =>
      set(lantern, { [`${SCALDS}.consumption.targets`]: targets });
    const spends = cost(
      { type: 'itemUses', value: '1' },
      { type: 'hitDice', value: '2' },
    );
    expect(said(only(all(cost(), { file: spends })))).toEqual([
      null,
      'Spends 1 charge; consumption.targets.1.type: hitDice; ' +
        'consumption.targets.1.value: 2',
    ]);
  });

  it('a 0 its words leave out is said', () => {
    const damage = (more: Obj) =>
      set(lantern, {
        'system.damage.base': { number: null, denomination: 6, ...more },
      });
    const d = only(
      all(damage({ bonus: '1' }), { file: damage({ number: 0, bonus: '5' }) }),
    );
    expect(d.file).toContain('number: 0');
  });

  it('a field beside one that has words is still said', () => {
    const lasts = (value: Obj) => set(lantern, { 'system.duration': value });
    const was = lasts({ units: '', value: '', concentration: false });
    const file = lasts({ units: 'perm', value: '1', concentration: true });
    expect(said(only(all(was, { file })))[1]).toBe(
      'Needs concentration; system.duration.units: perm; ' +
        'system.duration.value: 1',
    );
  });

  it("a GM's setting that would go, and a change with no words, are said", () => {
    const ac = { key: 'system.attributes.ac.bonus', type: 'add', value: '1' };
    const with_ = (...changes: Obj[]) =>
      set(lantern, { 'effects.0.system.changes': changes });
    const d = only(
      all(lantern, {
        foundry: with_({ ...ac, priority: 50 }),
        file: with_(
          ac,
          {
            key: 'system.attributes.ac.calc',
            type: 'override',
            value: 'custom',
          },
          { key: 'system.attributes.hp.max', type: 'add', value: '5' },
        ),
      }),
    );
    expect(d.foundry).toBe(
      'AC +1; system.changes.0.priority: 50; system.changes.1.key: none; ' +
        'system.changes.1.type: none; system.changes.1.value: none',
    );
    expect(d.file).toBe(
      'AC +1, maximum hit points +5; system.changes.0.priority: none; ' +
        'system.changes.1.key: system.attributes.ac.calc; ' +
        'system.changes.1.type: override; system.changes.1.value: custom',
    );
  });

  it('two values that read the same are told apart by their fields', () => {
    const custom = { enabled: true, formula: '2d6' };
    expect(
      said(only(all(lantern, { file: damage({ ...fire, custom }) }))),
    ).toEqual([
      '2d6 fire',
      '2d6 fire; damage.parts.0.custom.enabled: true; ' +
        'damage.parts.0.custom.formula: 2d6',
    ]);
    // Also when another entry's words do change.
    const file = damage({ ...fire, custom }, cold);
    expect(only(all(lantern, { file })).file).toContain(
      'damage.parts.0.custom.formula: 2d6',
    );
  });

  it("where a description's images and links go", () => {
    const text = (html: string) => set(lantern, { [TEXT]: `<p>${html}</p>` });
    const file = text('New. <img src="a.webp"> <a href="https://x.y">x</a>');
    expect(said(only(all(text('Old.'), { file })))).toEqual([
      'Old.\nImages and links: none',
      'New. x\nImages and links: a.webp, https://x.y',
    ]);
    for (const [was, is] of [
      ["icons/Finn's lamp.webp", "icons/Finn's other.webp"],
      ['icons/my lamp.webp', 'icons/my other.webp'],
    ]) {
      const from = text(`Old. <img src="${was}">`);
      const to = text(`New. <img src="${is}">`);
      expect(said(only(all(from, { file: to })))).toEqual([
        `Old.\nImages and links: ${was}`,
        `New.\nImages and links: ${is}`,
      ]);
    }
  });

  it('several by one name are numbered', () => {
    const attack = (_id: string, bonus: string) => ({
      _id,
      type: 'attack',
      attack: { bonus },
    });
    const file = acts(attack(SCALD, '1'), attack(SHADE, '2'));
    const was = acts(attack(SCALD, ''), attack(SHADE, ''));
    expect(list(all(was, { file })).map(([heading]) => heading)).toEqual([
      'Tide Lantern › Attack 1',
      'Tide Lantern › Attack 2',
    ]);
    // Two kinds of part by one name are told apart by what they are.
    const rage = (more: Obj) => [
      { ...shade, name: 'Rage', effects: [{ _id: GLOW }], ...more },
      { ...shade, _id: EXTRA, name: 'Rage' },
    ];
    const raging = (more: Obj, on: Obj) =>
      set(acts(...rage(more)), {
        effects: [{ ...glow, name: 'Rage', ...on }],
      });
    const before = raging({}, {});
    const icon = { img: 'rage.webp' };
    expect(
      list(all(before, { file: raging(icon, icon) })).map(([h]) => h),
    ).toEqual([
      'Tide Lantern › Rage 1 (activity)',
      'Tide Lantern › Rage (effect)',
    ]);
    const gone = set(raging({ effects: [] }, {}), { effects: [] });
    expect(
      compare(all(before, { file: gone })).differences.at(-1)!.foundry,
    ).toContain('its link in Rage 1 (activity))');
  });

  it('two differences never read the same', () => {
    const file = set(lantern, {
      [RANGE]: '60',
      'system.range': { value: 60, units: 'ft' },
    });
    expect(list(all(lantern, { file })).map((d) => d.slice(0, 2))).toEqual([
      ['Tide Lantern', 'Range'],
      ['Tide Lantern › Scald', 'Range'],
    ]);
    // The only activity needs no name of its own.
    const one = set(lantern, { [RANGE]: '60' });
    expect(only(all(lantern, { file: one })).heading).toBe('Tide Lantern');
  });
});

describe('takeUnits', () => {
  /** Every value with its path, parts by their ids, order and all. */
  const flat = (value: unknown, path = ''): [string, string][] => {
    const entries: [string, unknown][] =
      Array.isArray(value) && value.some((v) => isObj(v) && v._id && v.name)
        ? value.map((v: Obj) => [String(v._id), v])
        : isObj(value)
          ? Object.entries(value)
          : [];
    return entries.length
      ? entries.flatMap(([k, v]) => flat(v, path ? `${path}.${k}` : k))
      : [[path, JSON.stringify(value)]];
  };
  const changed = (a: Obj, b: Obj): string[] => {
    const [x, y] = [new Map(flat(a)), new Map(flat(b))];
    return [...new Set([...x.keys(), ...y.keys()])].filter(
      (k) => x.get(k) !== y.get(k),
    );
  };
  const HOLDS: Record<string, string> = { activities: 'system.activities' };

  const file = set(acts({ ...scald, img: 'a.webp' }, shade), {
    name: 'Tide Lamp',
    [CHARGES]: '4',
    [TEXT]: '<p>New.</p>',
    'system.price.value': 12,
    'system.properties': [],
    'system.crew': { max: 2 },
    effects: [set(glow, { transfer: false, 'system.changes': [] })],
  });
  const foundry = set(acts(set(scald, { 'range.value': '60' })), {
    _stats: { systemVersion: '6.2.0' },
    folder: 'gmfolder00000001',
    'system.price.denomination': 'sp',
    'system.uses.max': '7',
    'system.cover': 0.5,
    'flags.lamp-lights.on': true,
  });
  const gear = (n: number, more: Obj = {}) =>
    set(crab, { 'items.0.system.weight.value': n, ...more });
  const fixtures: Record<string, Versions> = {
    'changes on both sides': all(lantern, { file, foundry }),
    'no last send': { sent: null, stored: null, file, foundry },
    'parts gone from the file': all(foundry, {
      file: set(lantern, { effects: [], 'system.activities': {} }),
    }),
    'parts removed in Foundry': all(lantern, {
      foundry: set(lantern, { effects: [], 'system.activities': {} }),
    }),
    'an item on a creature': all(crab, {
      file: gear(2, { [`items.0.system.activities.${EXTRA}.img`]: 'a.webp' }),
      foundry: gear(3),
    }),
    "a GM's own parts on gear": all(crab, {
      file: gear(2),
      foundry: gear(1, {
        [`items.0.system.activities.${SHADE}`]: { ...shade, name: 'Trip' },
        'items.0.effects': [glow],
        'items.0.system.quantity': 3,
      }),
    }),
  };

  for (const [name, v] of Object.entries(fixtures))
    it(`takes nothing that isn't picked: ${name}`, () => {
      const before = structuredClone(v);
      const { differences, file: from } = compare(v);
      expect(differences.length).toBeGreaterThan(1);
      for (const d of differences) {
        const out = takeUnits(v.foundry!, from!, [d]);
        const at = d.part.map((p) => `${HOLDS[p.kind] ?? p.kind}.${p.id}`);
        const differs = changed(v.foundry!, out);
        if (d.paths.length)
          expect(differs.sort()).toEqual(
            d.paths.map((p) => [...at, p].join('.')).sort(),
          );
        else {
          expect(differs.length).toBeGreaterThan(0);
          // An emptied list reads as a value of its own.
          const under = [
            ...at.slice(0, -1),
            at.at(-1)!.split('.').slice(0, -1).join('.'),
          ];
          // What pointed at one that went goes with it, and that's said.
          const link = d.part[0].id === GLOW ? `${SCALDS}.effects` : '';
          if (differs.includes(link))
            expect(d.foundry).toContain('its link in Scald)');
          for (const p of differs.filter((p) => p !== link))
            expect(`${p}.`).toMatch(
              p === under.join('.') ? /./ : `${at.join('.')}.`,
            );
        }
      }
      // With all of them, nothing is left to list.
      const done = takeUnits(v.foundry!, from!, differences);
      expect(compare({ ...v, foundry: done }).differences).toEqual([]);
      expect(v).toEqual(before);
    });

  // Longer lists, formulas, and settings the words don't have.
  const wordy: Versions = all(lantern, {
    file: set(lantern, {
      [`${SCALDS}.damage.parts`]: [
        {
          number: 2,
          denomination: 6,
          types: ['fire'],
          custom: { enabled: true, formula: '2d6' },
        },
        {
          number: 1,
          denomination: 4,
          types: ['cold'],
          scaling: { mode: 'whole', number: 1 },
        },
      ],
      [`${SCALDS}.consumption`]: {
        spellSlot: true,
        targets: [
          { type: 'itemUses', value: '1' },
          { type: 'hitDice', value: '2' },
        ],
      },
      [`${SCALDS}.duration`]: { units: 'minute', value: '1' },
      'system.uses.recovery': [
        { period: 'dawn', type: 'formula', formula: 'max(1, 1d4 - 1)' },
        { period: 'lr', type: 'recoverAll' },
      ],
      'effects.0.system.changes': [
        { key: 'system.attributes.ac.calc', type: 'override', value: 'custom' },
        { key: 'system.traits.dr.value', type: 'add', value: 'fire' },
      ],
    }),
    foundry: set(lantern, {
      [`${SCALDS}.damage.critical`]: { bonus: '1d6' },
      [`${SCALDS}.duration`]: { units: 'inst', concentration: true },
      'effects.0.system.changes.0.priority': 50,
    }),
  });

  /** Each value a pick writes or takes away is in the words, or by its path. */
  function saysAll(v: Versions): void {
    const leaves = (value: unknown, path = ''): string[] =>
      value && typeof value === 'object'
        ? Object.entries(value).flatMap(([k, x]) =>
            leaves(x, path ? `${path}.${k}` : k),
          )
        : [path];
    const { differences, file } = compare(v);
    for (const d of differences.filter((d) => d.paths.length)) {
      const partOf = (doc: Obj) =>
        d.part.reduce(
          (held, { kind, id }) =>
            partsIn(held).find((p) => p.kind === kind && p.id === id)!.data,
          doc,
        );
      const was = partOf(v.foundry!);
      const now = partOf(takeUnits(v.foundry!, file!, [d]));
      const key = d.id.slice(d.id.lastIndexOf('|') + 1);
      const words = (doc: Obj) => shownUnit(doc, key, []);
      // One with no words is shown as it is.
      if (!words(was) && !words(now)) continue;
      for (const path of new Set([...leaves(was), ...leaves(now)])) {
        const [a, b] = [valueAt(was, path), valueAt(now, path)];
        if ((a ?? '') === (b ?? '') || typeof (a ?? b) === 'object') continue;
        if (d.foundry?.includes(`${path}: `)) continue;
        if (d.file?.includes(`${path}: `)) continue;
        // Then the words say it: they differ, and would with another value.
        expect(words(was), path).not.toBe(words(now));
        const held = b === undefined ? was : now;
        const others = [b === undefined ? b : a, '99', b !== true];
        if (path.endsWith('.type') && path.includes('recovery'))
          others.push('loseAll');
        expect(
          others.some(
            (value) => words(set(held, { [path]: value })) !== words(held),
          ),
          path,
        ).toBe(true);
      }
    }
  }
  /** What there is to compare after an update that took what's picked at first. */
  function updated(v: Versions): Versions {
    const { differences, file } = compare(v);
    const goes = (d: Difference) => d.pick === 'file';
    const now = takeUnits(v.foundry!, file!, differences.filter(goes));
    const kept = differences.filter((d) => !goes(d));
    return {
      sent: file,
      stored: takeUnits(now, file!, kept),
      file: v.file,
      foundry: now,
    };
  }

  // The other kinds: much changed, added and taken away at once.
  const wight: Obj = {
    _id: 'wightactor000001',
    name: 'Candle Wight',
    type: 'npc',
    system: {
      abilities: { str: { value: 10, proficient: 0 } },
      skills: { ste: { value: 1 } },
      attributes: {
        ac: { calc: 'flat', flat: 12 },
        hp: { value: 9, max: 9, formula: '2d8' },
        movement: { walk: '30', units: 'ft', hover: false },
        senses: { units: 'ft', ranges: { darkvision: 60 }, special: '' },
      },
      details: { cr: 0.25, type: { value: 'undead' }, alignment: 'Neutral' },
      traits: {
        size: 'med',
        di: { value: ['poison'], bypasses: [], custom: '' },
        ci: { value: [], custom: '' },
        languages: { value: ['common'], custom: '', communication: {} },
      },
      resources: { legact: { max: 0, spent: 0 } },
      source: { book: 'TTR', page: '', rules: '2024', revision: 1 },
    },
    items: [],
    effects: [],
  };
  const chandler: Obj = {
    _id: 'chandlerclass001',
    name: 'Chandler',
    type: 'class',
    system: {
      levels: 1,
      hd: { denomination: 'd8', spent: 0 },
      primaryAbility: { value: ['int'], all: true },
      spellcasting: { progression: 'none', ability: '' },
      advancement: {
        wickgrant0000001: {
          _id: 'wickgrant0000001',
          type: 'ItemGrant',
          level: 1,
          title: '',
          configuration: { items: [{ uuid: 'a.wick' }], optional: false },
        },
        wicktrait0000001: {
          _id: 'wicktrait0000001',
          type: 'Trait',
          level: 1,
          configuration: { mode: 'default', grants: ['saves:int'] },
        },
        wickscale0000001: {
          _id: 'wickscale0000001',
          type: 'ScaleValue',
          configuration: { type: 'number', scale: { 1: { value: 2 } } },
        },
      },
    },
  };
  const hazards: Obj = {
    _id: 'hazardtable00001',
    name: 'Road Hazards',
    formula: '1d6',
    replacement: true,
    displayRoll: true,
    description: '<p>Roll on the road.</p>',
    results: [
      {
        _id: 'mudresult0000001',
        type: 'text',
        name: '',
        range: [1, 3],
        weight: 3,
        description: 'Mud',
      },
    ],
  };
  const road: Obj = {
    _id: 'roadjournal00001',
    name: 'The Road',
    pages: [
      {
        _id: 'roadpage00000001',
        name: 'Ruts',
        type: 'text',
        title: { show: true, level: 1 },
        text: { format: 1, content: '<p>It is long.</p>' },
      },
    ],
  };
  const CLASS = 'system.advancement';
  const others: Record<string, Versions> = {
    'a creature': all(wight, {
      file: set(wight, {
        'system.abilities.str': { value: 14, proficient: 1, max: 20 },
        'system.skills.ste': { value: 2, bonuses: { check: '+1' } },
        'system.attributes.ac': { calc: 'natural', flat: 15 },
        'system.attributes.hp': { value: 20, max: 30, formula: '5d8' },
        'system.attributes.movement': { walk: '0', fly: '30', hover: true },
        'system.attributes.senses.ranges': { blindsight: 10 },
        'system.details.cr': 3,
        'system.details.type': { value: 'custom', custom: 'Wax', swarm: 'sm' },
        'system.traits.di': { value: [], bypasses: ['mgc'], custom: 'ash' },
        'system.traits.languages.communication': {
          telepathy: { value: 60, units: 'ft' },
        },
        'system.resources.legact': { max: 3, spent: 1 },
        'system.source.page': '4',
      }),
    }),
    'a class': all(chandler, {
      file: set(chandler, {
        'system.levels': 2,
        'system.hd': { denomination: 'd10', spent: 1, additional: '2' },
        'system.primaryAbility': { value: ['int', 'wis'], all: false },
        'system.spellcasting': {
          progression: 'full',
          ability: 'int',
          preparation: { formula: '@abilities.int.mod' },
        },
        [`${CLASS}.wickgrant0000001.configuration`]: {
          items: [{ uuid: 'a.flame' }],
          optional: true,
        },
        [`${CLASS}.wickgrant0000001.level`]: 2,
        [`${CLASS}.wicktrait0000001.configuration`]: {
          mode: 'expertise',
          grants: ['skills:prc'],
          choices: [{ count: 2, pool: ['skills:*'] }],
          allowReplacements: true,
        },
        [`${CLASS}.wickscale0000001.configuration.scale`]: {
          1: { number: 2, faces: 6 },
          5: { value: 4 },
        },
      }),
    }),
    'a table': all(hazards, {
      file: set(hazards, {
        formula: '1d8',
        replacement: false,
        displayRoll: false,
        description: '<p>Roll at dusk.</p>',
        'results.0.range': [1, 4],
        'results.0.weight': 6,
        'results.0.drawn': true,
        'results.0.description': 'Deep mud',
      }),
    }),
    'a journal': all(road, {
      file: set(road, {
        'pages.0.name': 'Bees',
        'pages.0.title': { show: false, level: 2 },
        'pages.0.text': { format: 2, content: '<p>It is short.</p>' },
      }),
    }),
  };

  for (const [name, v] of Object.entries({ ...fixtures, wordy, ...others }))
    it(`writes nothing it doesn't say, twice: ${name}`, () => {
      saysAll(v);
      const next = updated(v);
      saysAll(next);
      const { differences } = compare(next);
      expect(differences.filter((d) => d.under !== 'foundry')).toEqual([]);
      // Nor does the next change to the file bring anything else along.
      const later = { ...next, file: set(v.file!, { 'system.tide': 1 }) };
      saysAll(later);
      expect(
        compare(later).differences.filter((d) => d.pick === 'file'),
      ).toHaveLength(1);
    });

  it("what a GM put on a creature's gear is theirs, update after update", () => {
    const dagger = 'items.0.system';
    const trip = { ...shade, _id: SHADE, name: 'Trip' };
    const oil = { ...glow, name: 'Oiled' };
    const foundry = set(crab, {
      [`${dagger}.activities.${SHADE}`]: trip,
      [`${dagger}.price`]: { value: 9, denomination: 'gp' },
      'items.0.effects': [oil],
    });
    const PRICE = ['Tide Lantern › Dagger', 'Price', 'foundry', 'foundry'];
    const file = (weight: number, more: Obj = {}) =>
      set(crab, { [`${dagger}.weight.value`]: weight, ...more });
    const WEIGHT = ['Tide Lantern › Dagger', 'Weight', 'file', 'file'];

    const first = all(crab, { file: file(2), foundry });
    expect(list(first)).toEqual([WEIGHT, PRICE]);
    const second = updated(first);
    expect(list(second)).toEqual([PRICE]);
    const third = updated({ ...second, file: file(3) });
    expect(list({ ...second, file: file(3) })).toEqual([WEIGHT, PRICE]);
    expect(list(third)).toEqual([PRICE]);
    expect(
      partsIn((third.foundry!.items as Obj[])[0]).map((p) => p.name),
    ).toEqual(['', 'Trip', 'Oiled']);
    // Newer gear is looked up for the last send and for the file.
    const newer = { [`${dagger}.damage.base.denomination`]: 6 };
    expect(
      list({ ...third, sent: file(3, newer), file: file(3, newer) }),
    ).toEqual([['Tide Lantern › Dagger', 'Damage', 'file', 'file'], PRICE]);
    // One of the file's own by that name goes beside it.
    const own = file(3, {
      [`${dagger}.activities.${SCALD}`]: { ...trip, _id: SCALD },
    });
    expect(list({ ...third, file: own }).map((d) => d.slice(1))).toEqual([
      PRICE.slice(1),
      ['New', 'file', 'file'],
    ]);
    // By its id too, it's the same one, and two people's work.
    const theirs = file(3, {
      [`${dagger}.activities.${SHADE}`]: { ...trip, img: 'trip.webp' },
    });
    expect(list({ ...third, file: theirs })).toEqual([
      PRICE,
      ['Tide Lantern › Dagger › Trip', 'Icon', 'both', 'foundry'],
    ]);
  });

  it('two that hold the very same, with new ids, are still those two', () => {
    const two = (a: string, b: string, more: Obj = {}) =>
      acts({ ...bite, _id: a }, { ...bite, _id: b, ...more });
    const file = two(SHADE, GLOW);
    let v = all(two(SCALD, EXTRA), { file });
    // One of them edited in Foundry.
    const range = { value: '30', units: 'ft' };
    let edited = { ...v, foundry: two(SCALD, EXTRA, { range }) };
    for (let n = 0; n < 2; n++) {
      expect(list(v)).toEqual([]);
      v = updated(v);
      const d = only(edited);
      expect([d.part[0].id, d.what, d.under, d.pick]).toEqual([
        EXTRA,
        'Range',
        'foundry',
        'foundry',
      ]);
      const next = updated(edited);
      expect(next.foundry).toEqual(edited.foundry);
      edited = next as typeof edited;
    }
  });

  // An item of the file's own, and one copied from a compendium's.
  const plain = set(crab, { 'items.0._stats': {} });
  const what = (v: Versions) => list(v).map((d) => d.slice(1));
  const held = (doc: Obj) => (doc.items as Obj[])[0];

  for (const [where, creature] of [
    ['an item', plain],
    ['gear', crab],
  ] as const) {
    const bites = (...a: Obj[]) =>
      set(creature, { 'items.0.system.activities': parts(...a) });
    const sent = { ...bite, name: 'Bite' };
    const longer = set(sent, { 'range.value': '10' });
    const theirs = set({ ...sent, _id: SHADE }, { 'range.value': '30' });
    const after = (file: Obj) => ({
      // Theirs has been through an update, and then the first one went.
      ...updated(all(bites(sent), { foundry: bites(sent, theirs) })),
      file,
      foundry: bites(theirs),
    });

    for (const [name, file, listed] of [
      ['unchanged', bites(sent), [['Removed in Foundry', 'foundry']]],
      ['changed', bites(longer), [['Removed in Foundry', 'both']]],
      ['dropped', bites(), []],
    ] as const)
      it(`a GM's copy isn't the one they deleted, ${name} in the file, on ${where}`, () => {
        const v = after(file);
        expect(what(v)).toEqual(listed.map((d) => [...d, 'foundry']));
        expect(updated(v).foundry).toEqual(v.foundry);
      });

    const hurt = { damage: { parts: [{ number: 3, denomination: 6 }] } };
    const later = bites({ ...longer, ...hurt });
    const none = { ...creature, items: [] };
    const GONE = 'Not in this file any more';

    it(`one both added stays two, update after update, on ${where}`, () => {
      const was = bites();
      for (const stored of [was, null]) {
        const foundry = bites(theirs);
        const first = { sent: was, stored, file: bites(sent), foundry };
        expect(what(first)).toEqual([['New', 'file', 'file']]);
        const next = updated(first);
        expect(next.foundry).toEqual(bites(theirs, sent));
        expect(what(next)).toEqual([]);
        // The file changes its own, and that one gets it.
        expect(what({ ...next, file: later })).toEqual([
          ['Range', 'file', 'file'],
          ['Damage', 'file', 'file'],
        ]);
        expect(updated({ ...next, file: later }).foundry).toEqual(
          bites(theirs, { ...longer, ...hurt }),
        );
        expect(what({ ...next, file: was })).toEqual([[GONE, 'file', 'file']]);
        expect(what({ ...next, file: none })).toEqual([
          [GONE, 'both', 'foundry'],
        ]);
      }
    });

    // Changed since, or reading as it was sent.
    for (const [name, again] of [
      ['another', theirs],
      ['the very same', { ...sent, _id: SHADE }],
    ] as const)
      it(`${name} a GM made again is theirs, on ${where}`, () => {
        const was = bites(sent);
        const foundry = bites(again);
        const removed = (under: string) => [
          ['Removed in Foundry', under, 'foundry'],
        ];
        for (const stored of [was, null]) {
          let v: Versions = { sent: was, stored, file: was, foundry };
          for (let n = 0; n < 2; n++) {
            expect(what(v)).toEqual(removed('foundry'));
            expect(what({ ...v, file: later })).toEqual(removed('both'));
            const now = updated({ ...v, file: later }).foundry!;
            expect(now).toEqual(foundry);
            // Dropped by the file, there's nothing to remove but what holds it.
            expect(what({ ...v, file: bites() })).toEqual([]);
            expect(what({ ...v, file: none })).toEqual([
              [GONE, 'both', 'foundry'],
            ]);
            v = updated(v);
          }
        }
      });

    it(`${where} stays while it holds a GM's part, update after update`, () => {
      const foundry = bites(sent, { ...shade, name: 'Trip' });
      let v = all(bites(sent), { foundry });
      for (let n = 0; n < 2; n++) {
        const dropped = { ...v, file: { ...creature, items: [] } };
        expect(what(dropped)).toEqual([
          ['Not in this file any more', 'both', 'foundry'],
        ]);
        expect(updated(dropped).foundry).toEqual(foundry);
        // So does the document, and one that's only that item.
        expect(what({ ...v, file: null })).toEqual(what(dropped));
        const item = Object.fromEntries(
          Object.entries(v).map(([k, doc]) => [k, held(doc!)]),
        ) as unknown as Versions;
        expect(what({ ...item, file: null })).toEqual(what(dropped));
        v = updated(v);
      }
    });
  }

  it("a new part isn't one the file dropped, though it got that one's id", () => {
    const bites = (...a: Obj[]) =>
      set(plain, { 'items.0.system.activities': parts(...a) });
    // Edited, so it stayed in Foundry when the file dropped it.
    const theirs = set(bite, { 'range.value': '60' });
    const dropped = updated(
      all(bites(bite), { file: bites(), foundry: bites(theirs) }),
    );
    expect(dropped.foundry).toEqual(bites(theirs));
    // The next build numbers another from the start again.
    const hits = (bonus: string) => set(bite, { 'attack.bonus': bonus });
    for (const v of [dropped, updated(dropped)]) {
      const added = { ...v, file: bites(hits('1')) };
      expect(what(added)).toEqual([['New', 'file', 'file']]);
      const next = updated(added);
      const later = { ...next, file: bites(hits('2')) };
      expect(what(later)).toEqual([['Attack', 'file', 'file']]);
      const [first, second] = partsIn(held(updated(later).foundry!));
      expect(first.data).toEqual(theirs);
      expect(second.data).toEqual({ ...hits('2'), _id: second.id });
      // Also once the GM has deleted the old one.
      expect(what({ ...added, foundry: bites() })).toEqual([
        ['New', 'file', 'file'],
      ]);
    }
  });

  it("newer gear's part by the name of a GM's own goes in beside it", () => {
    const gear = (...a: Obj[]) =>
      set(crab, { 'items.0.system.activities': parts(...a) });
    const thrown = (_id: string, value: string): Obj => ({
      ...bite,
      _id,
      name: 'Throw',
      range: { value, units: 'ft' },
    });
    const theirs = thrown(SHADE, '60');
    const v = updated(all(gear(bite), { foundry: gear(bite, theirs) }));
    const file = gear(bite, thrown(SCALD, '20'));
    // The last send's gear may be looked up again too, or be what went.
    for (const sent of [file, v.sent]) {
      const newer = { ...v, sent, file };
      const d = only(newer);
      expect([d.part.at(-1)!.id, d.what, d.under, d.pick]).toEqual([
        SCALD,
        'New',
        'file',
        'file',
      ]);
      const next = updated(newer);
      expect(next.foundry).toEqual(gear(bite, theirs, thrown(SCALD, '20')));
      expect(list(next)).toEqual([]);
    }
  });

  it('newer gear that Foundry has already, by an update with no copy, is it', () => {
    const now = set(crab, {
      [`items.0.system.activities.${SCALD}`]: { ...bite, _id: SCALD },
    });
    expect(list({ sent: now, stored: crab, file: now, foundry: now })).toEqual(
      [],
    );
  });

  it('a part that goes takes what points at it along', () => {
    // The file dropped the effect and its link; the GM added another to both.
    const mist = { ...glow, _id: EXTRA, name: 'Mist' };
    const relay = (more: Obj): Obj => ({
      ...shade,
      name: 'Relay',
      forward: { activity: SCALD },
      riders: { effect: [GLOW, EXTRA], activity: [] },
      ...more,
    });
    const text = `<p>@UUID[.ActiveEffect.${GLOW}]{it}</p>`;
    const sent = set(acts(scald, relay({ riders: { effect: [GLOW] } })), {
      [TEXT]: text,
    });
    const file = set(
      acts({ ...scald, effects: [] }, relay({ riders: { effect: [] } })),
      { effects: [], [TEXT]: text },
    );
    const foundry = set(
      acts({ ...scald, effects: [{ _id: GLOW }, { _id: EXTRA }] }, relay({})),
      { effects: [glow, mist], [TEXT]: text },
    );
    const update = (v: Versions) => {
      const { differences, file: from } = compare(v);
      const picked = differences.filter((d) => d.pick === 'file');
      return { picked, out: takeUnits(v.foundry!, from!, picked) };
    };
    const { picked, out } = update(all(sent, { file, foundry }));
    expect(picked.map((d) => [d.heading, d.foundry])).toEqual([
      [
        'Tide Lantern › Glow',
        'AC +1, always on (if it goes, so does its link in Scald and Relay)',
      ],
    ]);
    expect(out).toEqual(
      set(
        acts(
          { ...scald, effects: [{ _id: EXTRA }] },
          relay({ riders: { effect: [EXTRA], activity: [] } }),
        ),
        { effects: [mist], [TEXT]: text },
      ),
    );
    // An activity: what goes on to it, and what spends its uses.
    const spends = {
      consumption: {
        targets: [
          { type: 'activityUses', target: SCALD, value: '1' },
          { type: 'itemUses', target: '', value: '1' },
        ],
      },
    };
    const two = acts(scald, relay(spends));
    const gone = update(all(two, { file: acts(relay({})) }));
    expect(partsIn(gone.out).find((p) => p.id === SHADE)!.data).toMatchObject({
      forward: { activity: null },
    });
    const kept = takeUnits(
      two,
      compare(all(two, { file: acts(relay({})) })).file!,
      gone.picked.filter((d) => !d.paths.length),
    );
    expect(partsIn(kept).find((p) => p.id === SHADE)!.data.consumption).toEqual(
      {
        targets: [{ type: 'itemUses', target: '', value: '1' }],
      },
    );
  });

  it('a value the other side has none of goes, and leaves nothing half there', () => {
    const foundry = set(lantern, { 'system.crew': { max: 2 } });
    const file = set(lantern, { 'system.crew': null });
    const { differences, file: from } = compare(all(foundry, { file }));
    expect(takeUnits(foundry, from!, differences)).toEqual(file);
  });

  it("a kept edit isn't asked about again", () => {
    const file = set(lantern, { [CHARGES]: '4' });
    const foundry = set(acts(), { [CHARGES]: '7' });
    const first = compare(all(lantern, { file, foundry }));
    expect(first.differences.map((d) => d.under)).toEqual(['both', 'foundry']);
    // As an update keeps them: what the file has, and Foundry's with the
    // file's value of each one that was kept.
    const next: Versions = {
      sent: first.file,
      stored: takeUnits(foundry, first.file!, first.differences),
      file,
      foundry,
    };
    const second = compare(next).differences;
    expect(second.map((d) => [d.under, d.pick])).toEqual([
      ['foundry', 'foundry'],
      ['foundry', 'foundry'],
    ]);
    expect(second.map((d) => d.id)).toEqual(first.differences.map((d) => d.id));
    const later = set(file, { [CHARGES]: '5' });
    expect(
      compare({ ...next, file: later }).differences.map((d) => d.under),
    ).toEqual(['both', 'foundry']);
  });
});
