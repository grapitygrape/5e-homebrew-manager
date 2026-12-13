// The preview's newer types, its embeds (the file's own records) and the
// entity's fluff beneath it.
import { describe, it, expect } from 'vitest';
import { richPreview } from '../preview.ts';

const doc = {
  monster: [
    {
      name: 'Gob',
      source: 'HB',
      hasFluff: true,
      entries: [],
    },
  ],
  monsterFluff: [{ name: 'Gob', source: 'HB', entries: ['Gobs are small.'] }],
  feat: [{ name: 'Brave', source: 'HB', entries: ['You are brave.'] }],
  sense: [{ name: 'Tremorsense', source: 'HB', entries: ['You feel.'] }],
};

describe('preview: new types, embeds and fluff', () => {
  it('previews a sense', () => {
    const p = richPreview('sense', doc.sense[0], { doc });
    expect(p?.text).toContain('You feel.');
  });

  it("shows an embed of the file's own record", () => {
    const p = richPreview(
      'feat',
      {
        name: 'Bold',
        source: 'HB',
        entries: [
          { type: 'statblock', tag: 'feat', name: 'Brave', source: 'HB' },
        ],
      },
      { doc },
    );
    expect(p?.html).toContain('You are brave.');
  });

  it('prints fluff beneath the card, hideable by class, not in Discord', () => {
    const p = richPreview(
      'feat',
      { ...doc.feat[0], fluff: { entries: ['Lore.'] } },
      { doc },
    );
    expect(p?.html).toContain('class="record-fluff"');
    expect(p?.text).toMatch(/Lore\.$/);
    expect(p?.discord).not.toContain('Lore.');
    const off = richPreview(
      'feat',
      { ...doc.feat[0], fluff: { entries: ['Lore.'] } },
      { doc, fluff: false },
    );
    expect(off?.html).not.toContain('record-fluff');
  });
});
