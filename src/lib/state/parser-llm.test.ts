/**
 * The Builder's AI-model round trip: how a reply merges into the editor text.
 */
import { describe, it, expect } from 'vitest';

const { mergeReply, recheckNote } = await import('./parser-llm.ts');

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

describe('recheckNote', () => {
  const reply = JSON.stringify({
    spell: [
      { name: 'Beta Ray', source: 'Other' },
      { name: 'Gamma Lance', source: 'Other' },
    ],
  });
  const merged = mergeReply(BREW, reply);
  const note = {
    ...merged.note,
    warnings: ['Kept as is.', ...(merged.note.warnings ?? [])],
  };
  const docWith = (sources: string[], gammaSource = 'Other') => ({
    _meta: { sources: sources.map((json) => ({ json })) },
    spell: [
      { name: 'Alpha Bolt', source: 'MeBrew' },
      { name: 'Beta Ray', source: 'Other' },
      { name: 'Gamma Lance', source: gammaSource },
    ],
  });

  it('keeps the source warnings while _meta still lacks the source', () => {
    expect(merged.undeclared.map((e) => e.name)).toEqual([
      'Beta Ray',
      'Gamma Lance',
    ]);
    expect(recheckNote(note, merged.undeclared, docWith(['MeBrew']))).toBe(
      note,
    );
  });

  it('drops them once _meta declares it, or the entry moves to a declared source', () => {
    expect(
      recheckNote(note, merged.undeclared, docWith(['MeBrew', 'Other']))
        .warnings,
    ).toEqual(['Kept as is.']);
    const moved = recheckNote(
      note,
      merged.undeclared,
      docWith(['MeBrew'], 'MeBrew'),
    ).warnings;
    expect(moved).toHaveLength(2);
    expect(moved?.[1]).toMatch(/Beta Ray/);
  });
});
