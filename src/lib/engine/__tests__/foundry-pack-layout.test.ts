/**
 * The bridge module's compendium layout (foundry-homebrew-bridge/scripts/
 * lib/pack-layout.js): an export's compendia found by the export they
 * belong to rather than their label, their fixed order in the book's
 * sidebar folder, and the book's folder when the parent folder changes.
 */
import { describe, it, expect } from 'vitest';
import {
  PACK_ORDER,
  exportIdentity,
  findBookFolder,
  findExportPack,
  hexColor,
  moveBookFolder,
  packSort,
} from '../../../../foundry-homebrew-bridge/scripts/lib/pack-layout.js';

const world = (id: string, label: string, extra: Record<string, unknown> = {}) => ({
  id: `world.${id}`,
  label,
  packageType: 'world',
  ...extra,
});

describe('findExportPack', () => {
  const packs = [
    world('a-spells', 'Spells', { flag: { source: 'BookA', key: 'spell' } }),
    world('b-spells', 'Spells', { flag: { source: 'BookB', key: 'spell' } }),
    world('unmarked', 'Book C spells'),
    { id: 'mod.spells', label: 'Spells', packageType: 'module', flag: { source: 'BookD', key: 'spell' } },
  ];

  it('finds a pack by the export it belongs to, never by its label', () => {
    expect(findExportPack(packs, { source: 'bookb', key: 'spell' })).toEqual({
      id: 'world.b-spells',
      by: 'flag',
    });
    expect(findExportPack(packs, { source: 'BookA', key: 'monster' })).toBeNull();
    // An unmarked pack is never reused, whatever it's called.
    expect(findExportPack(packs, { source: 'BookC', key: 'spell' })).toBeNull();
    // A module's pack only by its id.
    expect(findExportPack(packs, { source: 'BookD', key: 'spell' })).toBeNull();
  });

  it('takes a pack id as is (a module pack)', () => {
    expect(findExportPack(packs, { id: 'mod.spells' })).toEqual({ id: 'mod.spells', by: 'id' });
    expect(findExportPack(packs, { id: 'mod.gone' })).toBeNull();
  });

  it('needs both parts of an identity', () => {
    expect(exportIdentity({ source: ' X ', key: 'spell' })).toEqual({ source: 'X', key: 'spell' });
    expect(exportIdentity({ source: 'X' })).toBeNull();
    expect(exportIdentity(null)).toBeNull();
    expect(findExportPack(packs, { source: 'BookA' })).toBeNull();
  });
});

describe('pack order', () => {
  it('puts the book first and creatures before tables, unknown keys last', () => {
    const order = ['monster', 'spell', 'book', 'table', 'class', 'mystery', 'card', 'deck'].sort(
      (a, b) => packSort(a) - packSort(b),
    );
    expect(order).toEqual(['book', 'class', 'spell', 'monster', 'table', 'deck', 'card', 'mystery']);
    expect(PACK_ORDER.slice(0, 3)).toEqual(['book', 'adventure', 'variantrule']);
    expect(packSort('book')).toBeGreaterThan(0);
  });

  it('takes only hex colours', () => {
    expect(hexColor('#AABBCC')).toBe('#aabbcc');
    expect(hexColor('red')).toBeNull();
    expect(hexColor(undefined)).toBeNull();
  });
});

describe("a book's sidebar folder when the parent folder setting changes", () => {
  const folders = [
    { id: 'gm' },
    { id: 'marked', book: 'TestBook' },
    { id: 'other', book: 'OtherBook' },
  ];

  it('finds the folder by the book, whatever it is called or wherever it is', () => {
    expect(findBookFolder(folders, 'testbook')).toBe('marked');
    expect(findBookFolder(folders, 'NewBook')).toBeUndefined();
    expect(findBookFolder(folders, '')).toBeUndefined();
  });

  it('moves it under the new parent while it is where the bridge put it', () => {
    // Top level, then a parent is set.
    expect(moveBookFolder({ current: null, placedIn: null }, 'hm')).toBe(true);
    // Parent cleared: back to the top level.
    expect(moveBookFolder({ current: 'hm', placedIn: 'hm' }, null)).toBe(true);
    expect(moveBookFolder({ current: 'hm', placedIn: 'hm' }, 'hm')).toBe(false);
  });

  it('leaves it where the GM put it, unless the folder the bridge put it in is gone', () => {
    expect(moveBookFolder({ current: 'gm', placedIn: null }, 'hm')).toBe(false);
    expect(moveBookFolder({ current: null, placedIn: 'old', placedInExists: false }, 'hm')).toBe(true);
  });
});
