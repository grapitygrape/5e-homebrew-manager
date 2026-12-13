/**
 * The bridge module's bookkeeping for writing exported documents into a
 * compendium (foundry-homebrew-bridge/scripts/lib/write.js): pack names, and
 * which documents replace, which are new and which are refused.
 */
import { describe, it, expect } from 'vitest';
import {
  freeName,
  packSlug,
  planWrite,
} from '../../../../foundry-homebrew-bridge/scripts/lib/write.js';

describe('pack names', () => {
  it('slugs a label and finds a free name', () => {
    expect(packSlug('My Book (DMM) spells')).toBe('my-book-dmm-spells');
    expect(packSlug('')).toBe('export');
    const taken = new Set(['spells', 'spells-2']);
    expect(freeName('spells', (n: string) => taken.has(n))).toBe('spells-3');
  });
});

describe('planWrite', () => {
  const doc = (id: string, name: string, type = 'spell') => ({
    _id: id,
    name,
    type,
  });

  it('replaces documents already there and creates the rest', () => {
    const plan = planWrite(
      new Set(['AAAAAAAAAAAAAAAA']),
      [doc('AAAAAAAAAAAAAAAA', 'Old'), doc('BBBBBBBBBBBBBBBB', 'New')],
      ['spell'],
    );
    expect(plan.replace.map((d: { name: string }) => d.name)).toEqual(['Old']);
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['New']);
    expect(plan.refused).toEqual([]);
  });

  it('refuses documents without an id, repeated ids and types the system lacks', () => {
    const plan = planWrite(
      new Set(),
      [
        { name: 'No id' },
        doc('CCCCCCCCCCCCCCCC', 'One'),
        doc('CCCCCCCCCCCCCCCC', 'Two'),
        doc('DDDDDDDDDDDDDDDD', 'Odd', 'starship'),
      ],
      ['spell'],
    );
    expect(plan.create.map((d: { name: string }) => d.name)).toEqual(['One']);
    expect(plan.refused.map((r: { name: string }) => r.name)).toEqual([
      'No id',
      'Two',
      'Odd',
    ]);
  });
});
