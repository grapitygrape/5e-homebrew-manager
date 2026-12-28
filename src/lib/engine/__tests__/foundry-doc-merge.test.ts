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
      ['Tide Lantern › Shade', 'description.chatFlavor', 'file'],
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

  it('one added in both is compared, not doubled', () => {
    const theirs = { ...shade, _id: EXTRA, img: 'icons/gm.webp' };
    const { differences, file } = compare(
      all(lantern, {
        file: acts(scald, hidden),
        foundry: acts(scald, theirs),
      }),
    );
    expect(differences.map((d) => [d.part, d.what, d.under])).toEqual([
      [[{ kind: 'activities', id: EXTRA }], 'Icon', 'both'],
    ]);
    expect(Object.keys((file!.system as Obj).activities as Obj)).toEqual([
      SCALD,
      EXTRA,
    ]);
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
    const same = (file: string, foundry: string) =>
      expect(
        list({
          sent: null,
          stored: null,
          file: set(lantern, { [TEXT]: file }),
          foundry: set(lantern, { [TEXT]: foundry }),
        }),
      ).toEqual([]);
    same(
      '<ul><li>a<ul><li>b</ul><li>c</ul>',
      '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>',
    );
    same(
      '<table><tr><td>1<td>2<tr><td>3</table>',
      '<table><tbody><tr><td>1</td><td>2</td></tr><tr><td>3</td></tr></tbody></table>',
    );
    // This id is made from the document's.
    same(
      '<section id="secret-aaaaaaaaaaaaaaaa">x</section>',
      '<section id="secret-bbbbbbbbbbbbbbbb">x</section>',
    );
    // Where a tag ends is an edit, and so is what a link points to.
    const from = (html: string) => set(lantern, { [TEXT]: html });
    const edit = (a: string, b: string) =>
      list(all(from(a), { foundry: from(b) })).length;
    expect(edit('<p><b>a b</b></p>', '<p><b>a</b> b</p>')).toBe(1);
    expect(edit('<p>&lt;b&gt;a</p>', '<p><b>a</b></p>')).toBe(1);
    expect(edit('<p>@UUID[Item.a]{x}</p>', '<p>@UUID[Item.b]{x}</p>')).toBe(1);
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
      what: 'documentUuid',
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
      file: '3d6 fire; damage.parts.0.scaling: {"number":1}',
    });
    const none = set(lantern, { [`${DAMAGE}.onSave`]: 'none' });
    expect(only(all(lantern, { file: none }))).toMatchObject({
      foundry: 'damage.onSave: half',
      file: 'damage.onSave: none',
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
          for (const p of differs)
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
