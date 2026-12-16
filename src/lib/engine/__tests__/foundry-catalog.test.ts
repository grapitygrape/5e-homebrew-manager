/**
 * Browse Foundry's catalog: the rows the bridge module builds from compendium
 * index entries (its own scripts/lib/catalog.js, imported across the repo
 * boundary like foundry-match.test.ts does), and the manager's grouping,
 * filtering and filter choices (engine/foundry/catalog.ts).
 */
import { describe, it, expect } from 'vitest';
import {
  catalogRow,
  groupKey,
} from '../../../../foundry-homebrew-bridge/scripts/lib/catalog.js';
import {
  EMPTY_FILTER,
  crLabel,
  describe as describeRow,
  facets,
  filterGroups,
  groupRows,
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

describe('grouping', () => {
  it('groups the same thing from different places, newest rules and the system first', () => {
    const groups = groupRows(rows, sources);
    expect(groups.length).toBe(4);
    expect(groups[0].rows.map((r) => r.source)).toEqual([
      'sys.spells24',
      'sys.spells',
      'mod.spells',
    ]);
    expect(groupKey(rows[0])).toBe(groupKey(rows[2]));
  });
});

describe('filtering', () => {
  const groups = groupRows(rows, sources);

  it('matches every word of the query in the name', () => {
    expect(
      filterGroups(groups, { ...EMPTY_FILTER, query: 'fire BALL' }, sources)
        .length,
    ).toBe(1);
    expect(
      filterGroups(groups, { ...EMPTY_FILTER, query: 'fire light' }, sources)
        .length,
    ).toBe(0);
  });

  it('keeps only the places that pass in a group', () => {
    const [g] = filterGroups(
      groups,
      { ...EMPTY_FILTER, query: 'fireball', rules: '2014' },
      sources,
    );
    expect(g.rows.map((r) => r.source)).toEqual(['sys.spells']);
  });

  it("ranges over a creature's CR and a spell's level", () => {
    const names = (f: Partial<typeof EMPTY_FILTER>) =>
      filterGroups(groups, { ...EMPTY_FILTER, ...f }, sources).map((g) =>
        g.rows[0].name.trim(),
      );
    expect(names({ doc: 'Actor', min: 1 })).toEqual(['Ogre']);
    expect(names({ type: 'spell', max: 0 })).toEqual(['Light']);
  });

  it('filters by package', () => {
    const [g] = filterGroups(groups, { ...EMPTY_FILTER, pkg: 'mod' }, sources);
    expect(g.rows.map((r) => r.source)).toEqual(['mod.spells']);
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
