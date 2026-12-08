/** Tests for lib/clipboard.ts — copying with and without navigator.clipboard. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from '../clipboard.ts';

/** A document just big enough for the textarea fallback; records what was copied. */
function fakeDocument(copyResult: boolean) {
  const copied: string[] = [];
  const area = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: () => {},
    select: () => {},
    remove: () => {},
  };
  const doc = {
    activeElement: null,
    body: { append: () => {} },
    createElement: () => area,
    execCommand: (cmd: string) => {
      if (cmd === 'copy' && copyResult) copied.push(area.value);
      return copyResult;
    },
  };
  return { doc, copied };
}

afterEach(() => vi.unstubAllGlobals());

describe('copyText', () => {
  it('uses navigator.clipboard when the page has it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await copyText('prompt');
    expect(writeText).toHaveBeenCalledWith('prompt');
  });

  it('falls back to the copy command over plain http, where clipboard is undefined', async () => {
    vi.stubGlobal('navigator', {});
    const { doc, copied } = fakeDocument(true);
    vi.stubGlobal('document', doc);
    await copyText('prompt');
    expect(copied).toEqual(['prompt']);
  });

  it('falls back when navigator.clipboard refuses', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('not focused'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { doc, copied } = fakeDocument(true);
    vi.stubGlobal('document', doc);
    await copyText('prompt');
    expect(copied).toEqual(['prompt']);
  });

  it('says how to fix it when both routes fail', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', fakeDocument(false).doc);
    await expect(copyText('prompt')).rejects.toThrow(/https or on localhost/);
  });
});
