/**
 * The Builder's AI-model round trip: the notes the prompt copies leave in the
 * header, and how a reply merges into the editor text.
 */
import { describe, it, expect, vi } from 'vitest';

const copyFixPrompt = vi.fn();
const copyConvertPrompt = vi.fn();

vi.mock('#lib/prompt-client.ts', () => ({
  copyFixPrompt: (...args: unknown[]) => copyFixPrompt(...args),
  copyConvertPrompt: (...args: unknown[]) => copyConvertPrompt(...args),
}));

const { copyConvertPromptNote, copyFixPromptNote, mergeReply } =
  await import('./parser-llm.ts');

const BREW = JSON.stringify(
  {
    _meta: { sources: [{ json: 'MeBrew', full: 'My Brew' }] },
    spell: [{ name: 'Alpha Bolt', source: 'MeBrew' }],
  },
  null,
  2,
);

const ctx = {
  file: 'Me; Brew.json',
  doc: JSON.parse(BREW) as Record<string, unknown>,
  raw: BREW,
  inHomebrew: true,
};

describe('copyFixPromptNote', () => {
  it('turns a failed copy into a note instead of throwing', async () => {
    copyFixPrompt.mockRejectedValueOnce(new Error('clipboard denied'));
    expect(await copyFixPromptNote(ctx)).toEqual({
      ok: false,
      text: "Couldn't copy a fix prompt: clipboard denied",
    });
  });

  it('describes a copied prompt', async () => {
    copyFixPrompt.mockResolvedValueOnce({ problems: 0, entities: 0, text: '' });
    const note = await copyFixPromptNote(ctx);
    expect(note.ok).toBe(true);
    expect(note.text).toMatch(/Nothing to fix/);
    expect(copyFixPrompt).toHaveBeenLastCalledWith(ctx);
  });
});

describe('copyConvertPromptNote', () => {
  it('passes the pasted text with the open file and leaves out empty warnings', async () => {
    copyConvertPrompt.mockResolvedValueOnce({
      statusLabel: 'paths known',
      warnings: [],
    });
    const { raw: _raw, ...open } = ctx;
    const note = await copyConvertPromptNote('Fireball. 3rd level.', open);
    expect(copyConvertPrompt).toHaveBeenLastCalledWith({
      source: 'Fireball. 3rd level.',
      ...open,
    });
    expect(note).toEqual({
      ok: true,
      text: 'Copied a convert prompt (paths known). Paste the reply into "Merge in JSON".',
      warnings: undefined,
    });
  });

  it('lets a failure reach the wizard', async () => {
    copyConvertPrompt.mockRejectedValueOnce(new Error('offline'));
    const { raw: _raw, ...open } = ctx;
    await expect(copyConvertPromptNote('x', open)).rejects.toThrow('offline');
  });
});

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
