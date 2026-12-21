/**
 * The Builder's AI-model round trip: how a reply merges into the editor text.
 */
import { describe, it, expect } from 'vitest';

const { mergeReply } = await import('./parser-llm.ts');

const BREW = JSON.stringify(
  {
    _meta: { sources: [{ json: 'MeBrew', full: 'My Brew' }] },
    spell: [{ name: 'Alpha Bolt', source: 'MeBrew' }],
  },
  null,
  2,
);

describe('mergeReply', () => {
  it('returns the edits, a note and the first entry added', () => {
    const reply = JSON.stringify({
      spell: [{ name: 'Beta Ray', source: 'MeBrew' }],
    });
    const merged = mergeReply(BREW, reply);
    expect(merged.first).toEqual({
      prop: 'spell',
      name: 'Beta Ray',
      source: 'MeBrew',
    });
    expect(merged.note.ok).toBe(true);
    expect(merged.note.text).toBe('Added 1 entry.');
    const inserted = merged.changes.map((c) => c.insert).join('');
    expect(inserted).toContain('Beta Ray');
  });

  it('throws for a reply with no entries', () => {
    expect(() => mergeReply(BREW, '{}')).toThrow(/No entries found/);
  });
});
