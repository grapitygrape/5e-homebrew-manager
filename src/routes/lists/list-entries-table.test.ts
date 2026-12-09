/**
 * The Lists page's entry table, rendered server-side: which columns each kind
 * of list shows, and how a table's text rows and ranges are drawn.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { ShopRow } from '#lib/engine/index.ts';
import type { ListEntry, ListKind } from '#lib/engine/shop-list.ts';
import ListEntriesTable from './ListEntriesTable.svelte';
import { toEditRows } from './list-rows.ts';
import { actionTags } from '#lib/__tests__/actions.ts';

const row = (name: string, over: Partial<ShopRow> = {}): ShopRow => ({
  hash: name.toLowerCase(),
  quantity: 1,
  found: true,
  name,
  source: 'XPHB',
  kind: 'item',
  type: 'G',
  level: null,
  baseValueCp: 100,
  valueCp: 100,
  weight: 1,
  ...over,
});

function draw(kind: ListKind, items: ListEntry[], resolved: ShopRow[]): string {
  let id = 0;
  const rows = toEditRows(items, resolved, () => id++);
  return render(ListEntriesTable, { props: { kind, rows, onremove: () => {} } }).body.replace(
    /<!--[\s\S]*?-->/g,
    '',
  );
}

/** The `data-column` names of the header cells, in order. */
const columns = (html: string): string[] =>
  [...html.matchAll(/<th\b[^>]*\sdata-column="([^"]+)"/g)].map((m) => m[1]);

describe('ListEntriesTable', () => {
  it('shows an items list with type, count, cost and weight', () => {
    const html = draw('items', [{ h: 'rope_xphb', c: 2 }], [row('Rope')]);
    expect(columns(html)).toEqual(['name', 'source', 'type', 'count', 'cost', 'weight']);
    expect(actionTags(html, 'remove-row')).toHaveLength(1);
  });

  it('shows a spells list with level and school, and no count', () => {
    const html = draw(
      'spells',
      [{ h: 'fireball_xphb', c: 1, page: 'spells.html' }],
      [row('Fireball', { kind: 'spell', type: 'spell', level: 3, school: 'V' })],
    );
    expect(columns(html)).toEqual(['name', 'source', 'level', 'school']);
    expect(html).toContain('3rd level');
    expect(html).toContain('Evocation');
  });

  it('shows a creatures list with CR, type and count', () => {
    const html = draw(
      'creatures',
      [{ h: 'goblin_xmm', c: 4, page: 'bestiary.html' }],
      [row('Goblin', { kind: 'creature', type: 'creature', cr: '1/4', creatureType: 'fey' })],
    );
    expect(columns(html)).toEqual(['name', 'source', 'cr', 'creature-type', 'count']);
    expect(html).toContain('1/4');
    expect(html).toContain('fey');
  });

  it('shows a table with weights, editable text rows and set ranges', () => {
    const html = draw(
      'table',
      [
        { h: 'rope_xphb', c: 1, weight: 2 },
        { text: 'A cold wind blows.' },
        { h: 'goblin_xmm', c: 1, page: 'bestiary.html', range: [5, 6] },
      ],
      [row('Rope'), row('Goblin', { kind: 'creature', type: 'creature' })],
    );
    expect(columns(html)).toEqual(['name', 'source', 'what', 'weight']);
    expect(html).toMatch(/<input[^>]*data-field="text"[^>]*value="A cold wind blows\."/);
    expect(html).toContain('Rolls 5–6');
    expect(actionTags(html, 'remove-row')).toHaveLength(3);
  });
});
