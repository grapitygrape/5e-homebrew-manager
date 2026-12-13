/**
 * RollTables from table lists: what results a list makes, and a table's
 * results read back as documents.
 */
import { describe, it, expect } from 'vitest';
import { resultsRaw, tableResults } from '../../../../foundry-homebrew-bridge/scripts/lib/roll-table.js';
import { NEPTUNIUM_ID } from '../../../../foundry-homebrew-bridge/scripts/lib/neptunium.js';

describe('tableResults', () => {
  it('makes document results for what was found and text for the rest', () => {
    const results = tableResults(
      [
        { h: 'goblin_xmm', c: 1, name: 'Goblin', range: [1, 4] },
        { text: 'A cold wind blows.', range: [5, 5] },
        { h: 'lost_xphb', c: 1, name: 'Lost Thing', range: [6, 8] },
      ],
      ['Actor.gob', null, null],
    );
    expect(results).toEqual([
      { type: 'document', documentUuid: 'Actor.gob', name: 'Goblin', range: [1, 4], weight: 4 },
      { type: 'text', name: '', description: 'A cold wind blows.', range: [5, 5], weight: 1 },
      { type: 'text', name: '', description: 'Lost Thing', range: [6, 8], weight: 3 },
    ]);
  });
});

describe('resultsRaw', () => {
  it('reads text results as text, and document results as their document', () => {
    const raw = resultsRaw(
      [
        { _id: 'r1', type: 'text', description: '<p>A cold wind blows.</p>', range: [1, 2], weight: 2 },
        { _id: 'r2', type: 'document', documentUuid: 'Actor.gob', range: [3, 3], weight: 1 },
      ],
      new Map([['Actor.gob', { name: 'Goblin', type: 'npc', flags: { [NEPTUNIUM_ID]: { hash: 'goblin_xmm' } } }]]),
    );
    expect(raw).toMatchObject([
      { id: 'r1', type: 'text', name: 'A cold wind blows.', range: [1, 2], weight: 2 },
      { id: 'r2', type: 'npc', name: 'Goblin', range: [3, 3], weight: 1, documentUuid: 'Actor.gob' },
    ]);
  });
});
