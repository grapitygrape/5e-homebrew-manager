/**
 * Exporting a table list as 5etools homebrew: one `table` with a roll column
 * and a result column, tagged where the entry resolved.
 */
import { describe, it, expect } from 'vitest';
import { buildTableBrew } from '../table-brew.ts';
import type { ShopRow } from '../item-list.ts';
import type { ShopFile } from '../shop-list.ts';

const row = (name: string, kind: ShopRow['kind'], found = true) =>
  ({ hash: name.toLowerCase(), name, source: 'XPHB', kind, found }) as ShopRow;

describe('buildTableBrew', () => {
  it('tags what resolved, keeps text plain, and rolls by range', () => {
    const list: ShopFile = {
      fileType: 'hbm-table',
      kind: 'table',
      name: 'Road Encounters',
      formula: '1d8',
      items: [
        { h: 'goblin_xmm', c: 1, page: 'bestiary.html', weight: 4 },
        { text: 'A cold wind blows.' },
        { h: 'fireball_xphb', c: 1, page: 'spells.html', range: [6, 7] },
        { h: 'lost_xphb', c: 1 },
      ],
    };
    const rows = [row('Goblin', 'creature'), row('Fireball', 'spell'), row('Lost Thing', 'item', false)];
    const [table] = buildTableBrew(list, rows, { source: 'HBMTables', now: 0 }).table;
    expect(table).toMatchObject({ name: 'Road Encounters', source: 'HBMTables', colLabels: ['d8', 'Result'] });
    expect(table.rows).toEqual([
      ['1–4', '{@creature Goblin|XPHB}'],
      ['5', 'A cold wind blows.'],
      ['6–7', '{@spell Fireball|XPHB}'],
      ['8', 'Lost Thing'],
    ]);
  });
});
