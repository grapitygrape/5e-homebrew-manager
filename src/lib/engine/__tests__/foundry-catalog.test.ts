/**
 * Browse Foundry's catalog: the rows the bridge module builds from compendium
 * index entries (its own scripts/lib/catalog.js, imported across the repo
 * boundary like foundry-match.test.ts does), the manager's filtering and
 * filter choices (engine/foundry/catalog.ts), and the tree the page draws
 * (engine/foundry/catalog-tree.ts).
 */
import { describe, it, expect } from 'vitest';
import { catalogRow } from '../../../../foundry-homebrew-bridge/scripts/lib/catalog.js';
import {
  AUTO_OPEN,
  buildTree,
  countPicked,
  PAGE_SIZE,
  treeLines,
  type TreeNode,
} from '../foundry/catalog-tree.ts';
import {
  EMPTY_FILTER,
  crLabel,
  describe as describeRow,
  facets,
  filterRows,
  labelOf,
} from '../foundry/catalog.ts';
import type { CatalogRow, CatalogSource } from '../foundry/types.ts';

const source = (
  collection: string,
  packageId: string,
  packageType: string,
  documentName = 'Item',
): CatalogSource => ({
  collection,
  label: collection,
  documentName,
  packageId,
  packageTitle: packageId.toUpperCase(),
  packageType,
  count: 0,
});
const sources: Record<string, CatalogSource> = {
  'sys.spells': source('sys.spells', 'sys', 'system'),
  'sys.spells24': source('sys.spells24', 'sys', 'system'),
  'mod.spells': source('mod.spells', 'mod', 'module'),
  'sys.monsters': source('sys.monsters', 'sys', 'system', 'Actor'),
  'world:Item': source('world:Item', 'my-world', 'world'),
};

describe('catalogRow', () => {
  it('reads an item index entry, leaving out empty fields', () => {
    const row = catalogRow(
      {
        _id: 'abc',
        name: 'Fireball',
        type: 'spell',
        img: 'icons/fire.webp',
        system: {
          level: 3,
          school: 'evo',
          type: { value: '' },
          source: { rules: '2024', book: '' },
        },
      },
      sources['sys.spells24'],
    );
    expect(row).toEqual({
      uuid: 'Compendium.sys.spells24.Item.abc',
      name: 'Fireball',
      doc: 'Item',
      type: 'spell',
      source: 'sys.spells24',
      level: 3,
      school: 'evo',
      rules: '2024',
      img: 'icons/fire.webp',
    });
  });

  it("reads an actor's CR, type and size", () => {
    const row = catalogRow(
      {
        _id: 'g1',
        name: 'Goblin',
        type: 'npc',
        system: {
          details: { cr: 0.25, type: { value: 'fey' } },
          traits: { size: 'sm' },
        },
      },
      sources['sys.monsters'],
    );
    expect(row).toMatchObject({
      doc: 'Actor',
      type: 'npc',
      cr: 0.25,
      sub: 'fey',
      size: 'sm',
    });
    expect(describeRow(row)).toBe('NPC · CR 1/4 · Small fey');
  });

  it('reads data whose fields are plain values, not objects', () => {
    // A vehicle's type is a word; some modules' source is the book's name.
    const vehicle = catalogRow(
      {
        _id: 'v1',
        name: 'Rowboat',
        type: 'vehicle',
        system: { details: { type: 'water' }, source: 'Some Book' },
      },
      sources['sys.monsters'],
    );
    expect(vehicle).toMatchObject({ sub: 'water', book: 'Some Book' });
    expect(vehicle.rules).toBe(undefined);
    const odd = catalogRow(
      {
        _id: 'o1',
        name: 'Odd',
        type: 'loot',
        system: { type: 'gem', source: 1 },
      },
      sources['mod.spells'],
    );
    expect(odd).toMatchObject({ sub: 'gem' });
    expect(odd.book).toBe(undefined);
  });

  it("gives a world document its own uuid, and keeps an entry's uuid when it has one", () => {
    expect(
      catalogRow(
        { _id: 'w1', name: 'Lamp', type: 'loot' },
        sources['world:Item'],
      ).uuid,
    ).toBe('Item.w1');
    expect(
      catalogRow(
        { _id: 'x', uuid: 'Compendium.a.b.Item.x', name: 'Lamp', type: 'loot' },
        sources['mod.spells'],
      ).uuid,
    ).toBe('Compendium.a.b.Item.x');
  });
});

it('puts the folders a document is in on its row, and nothing for none', () => {
  const entry = { _id: 'abc', name: 'Fireball', type: 'spell' };
  const src = sources['sys.spells24'];
  expect(catalogRow(entry, src, ['Evocation', '3rd Level']).path).toEqual([
    'Evocation',
    '3rd Level',
  ]);
  expect('path' in catalogRow(entry, src)).toBe(false);
});

const row = (
  r: Partial<CatalogRow> & { name: string; source: string },
): CatalogRow => ({
  uuid: `${r.source}.${r.name}`,
  doc: 'Item',
  type: 'spell',
  ...r,
});
const rows: CatalogRow[] = [
  row({ name: 'Fireball', source: 'mod.spells', level: 3 }),
  row({ name: 'Fireball', source: 'sys.spells', level: 3, rules: '2014' }),
  row({ name: 'fireball ', source: 'sys.spells24', level: 3, rules: '2024' }),
  row({ name: 'Light', source: 'sys.spells24', level: 0, rules: '2024' }),
  row({
    name: 'Goblin',
    source: 'sys.monsters',
    doc: 'Actor',
    type: 'npc',
    cr: 0.25,
    sub: 'fey',
  }),
  row({
    name: 'Ogre',
    source: 'sys.monsters',
    doc: 'Actor',
    type: 'npc',
    cr: 2,
    sub: 'giant',
  }),
];

describe('filtering', () => {
  const found = (f: Partial<typeof EMPTY_FILTER>) =>
    filterRows(rows, { ...EMPTY_FILTER, ...f }, sources);

  it('matches every word of the query in the name', () => {
    expect(found({ query: 'fire BALL' }).length).toBe(3);
    expect(found({ query: 'fire light' }).length).toBe(0);
  });

  it("ranges over a creature's CR and a spell's level", () => {
    const names = (f: Partial<typeof EMPTY_FILTER>) =>
      found(f).map((r) => r.name);
    expect(names({ doc: 'Actor', min: 1 })).toEqual(['Ogre']);
    expect(names({ type: 'spell', max: 0 })).toEqual(['Light']);
  });

  it('filters by package, and by one compendium of it', () => {
    expect(found({ pkg: 'mod' }).map((r) => r.source)).toEqual(['mod.spells']);
    expect(found({ pack: 'sys.spells24' }).map((r) => r.name.trim())).toEqual([
      'fireball',
      'Light',
    ]);
  });

  it("counts each filter's choices under the other filters", () => {
    const opts = facets(rows, { ...EMPTY_FILTER, doc: 'Actor' }, sources);
    // The kind list ignores its own choice, so both kinds stay offered.
    expect(opts.doc.map((o) => [o.value, o.count])).toEqual([
      ['Actor', 2],
      ['Item', 4],
    ]);
    expect(opts.sub.map((o) => o.label)).toEqual(['Fey', 'Giant']);
    expect(opts.pkg).toEqual([{ value: 'sys', label: 'SYS', count: 2 }]);
    expect(opts.pack).toEqual([
      { value: 'sys.monsters', label: 'sys.monsters', count: 2 },
    ]);
  });
});

describe('the tree', () => {
  const list: CatalogSource[] = [
    {
      ...sources['sys.spells24'],
      label: 'Spells',
      count: 3,
      path: ['Core', 'Rules'],
    },
    { ...sources['mod.spells'], label: 'Items', count: 1, path: [] },
    { ...sources['world:Item'], label: 'World items', count: 1, path: [] },
  ];
  const inFolder = (name: string, ...path: string[]) =>
    row({ name, source: 'sys.spells24', path });
  const own = [
    inFolder('Wish', '9th Level'),
    inFolder('Heal', '10th Level', 'Good'),
    inFolder('Alarm'),
    row({ name: 'Lamp', source: 'world:Item' }),
  ];
  const draw = (
    nodes: TreeNode[],
    opts: Partial<Parameters<typeof treeLines>[1]> = {},
  ) =>
    treeLines(nodes, { open: {}, ...opts }).map(
      (l) =>
        ' '.repeat(l.depth) +
        (l.kind === 'node'
          ? l.node.label
          : l.kind === 'row'
            ? l.row.name
            : `+${l.left}`),
    );

  it("nests compendiums in the sidebar's folders and documents in their own", () => {
    expect(draw(buildTree(list, own, false), { auto: true })).toEqual([
      'Core',
      ' Rules',
      '  Spells',
      '   9th Level',
      '    Wish',
      '   10th Level',
      '    Good',
      '     Heal',
      '   Alarm',
      'Items',
      'World items',
      ' Lamp',
    ]);
  });

  it('lists every compendium closed, with its size, before its documents are read', () => {
    const tree = buildTree(list, [], false);
    expect(draw(tree)).toEqual(['Core', 'Items', 'World items']);
    expect(tree[0].count).toBe(3);
  });

  it('leaves out what a filter empties', () => {
    const tree = buildTree(list, [own[0]], true);
    expect(draw(tree, { auto: true })).toEqual([
      'Core',
      ' Rules',
      '  Spells',
      '   9th Level',
      '    Wish',
    ]);
    expect(tree[0].count).toBe(1);
  });

  it('goes by package when the module names no folders', () => {
    const tree = buildTree([{ ...list[1], path: undefined }], [], false);
    expect(tree.map((n) => [n.label, n.children[0].label])).toEqual([
      ['MOD', 'Items'],
    ]);
  });

  it('draws a page of a large folder, and a filter opens only so many', () => {
    const big = (source: string) =>
      Array.from({ length: 450 }, (_, i) => row({ name: `S${i}`, source }));
    const packs = ['sys.spells', 'sys.spells24', 'mod.spells'].map((c) => ({
      ...sources[c],
      label: c,
      path: [],
    }));
    const tree = buildTree(
      packs,
      packs.flatMap((p) => big(p.collection)),
      true,
    );
    const lines = treeLines(tree, { open: {}, auto: true });
    expect(lines.filter((l) => l.kind === 'row').length).toBe(AUTO_OPEN);
    expect(lines.filter((l) => l.kind === 'node').length).toBe(3);
    expect(lines.find((l) => l.kind === 'more')).toMatchObject({
      left: 450 - PAGE_SIZE,
    });
  });

  it('counts the ticked documents under each node', () => {
    const tree = buildTree(list, own, false);
    const counts = countPicked(tree, new Set([own[0].uuid, own[1].uuid]));
    expect(counts.get(tree[0].key)).toBe(2);
    expect(counts.get('pack:world:Item')).toBe(0);
  });
});

describe('labels', () => {
  it('spells out dnd5e keys', () => {
    expect(labelOf('veryRare')).toBe('Very rare');
    expect(labelOf('some-module.tattoo')).toBe('Tattoo');
    expect(labelOf('evo')).toBe('Evocation');
    expect(crLabel(0.125)).toBe('1/8');
    expect(describeRow(rows[3])).toBe('Spell · cantrip');
  });
});
