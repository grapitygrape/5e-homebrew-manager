/** Tests for shared lib/util.ts helpers. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  downloadBlob,
  errorText,
  formatFolderOutcome,
  mapPool,
  toggleSet,
} from '../util.ts';

describe('errorText', () => {
  it('extracts Error.message', () => {
    expect(errorText(new Error('boom'))).toBe('boom');
  });

  it('stringifies non-Error values', () => {
    expect(errorText('plain')).toBe('plain');
    expect(errorText(42)).toBe('42');
  });
});

describe('formatFolderOutcome', () => {
  it('formats a clean single-folder success', () => {
    expect(formatFolderOutcome('Deployed to', 1, [])).toEqual({
      ok: true,
      text: 'Deployed to 1 folder',
    });
  });

  it('pluralizes multiple folders and appends per-folder errors', () => {
    expect(
      formatFolderOutcome('Added to', 2, [
        { label: 'Prod', message: 'locked' },
        { label: 'Stage', file: 'hb.json', message: 'parse error' },
      ]),
    ).toEqual({
      ok: false,
      text: 'Added to 2 folders · Prod: locked · Stage: hb.json — parse error',
    });
  });

  it('puts warnings first, and is not a plain success with them', () => {
    expect(
      formatFolderOutcome('Deployed to', 1, [], 'Failed', ['Went without X.']),
    ).toEqual({ ok: false, text: 'Went without X. · Deployed to 1 folder' });
  });

  it('uses the fallback when neither counts nor errors are present', () => {
    expect(formatFolderOutcome('Removed from', 0, [], 'Nothing done')).toEqual({
      ok: false,
      text: 'Nothing done',
    });
  });
});

describe('mapPool', () => {
  it('returns [] for an empty list without invoking workers', async () => {
    let called = 0;
    const out = await mapPool([], async () => {
      called++;
      return 1;
    });
    expect(out).toEqual([]);
    expect(called).toBe(0);
  });

  it('preserves input order while enforcing the concurrency limit', async () => {
    let active = 0;
    let peak = 0;
    const inputs = [40, 5, 30, 10, 25, 1, 15, 2];

    const out = await mapPool(
      inputs,
      async (ms, idx) => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, ms));
        active--;
        return `${idx}:${ms}`;
      },
      3,
    );

    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(1);
    expect(out).toEqual(inputs.map((ms, idx) => `${idx}:${ms}`));
  });
});

describe('toggleSet', () => {
  it('adds a missing key and removes a present one, leaving the original alone', () => {
    const start = new Set(['a']);
    const added = toggleSet(start, 'b');
    expect([...added]).toEqual(['a', 'b']);
    expect([...toggleSet(added, 'a')]).toEqual(['b']);
    expect([...start]).toEqual(['a']);
  });
});

describe('downloadBlob', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('clicks a link to a blob of the data under the file name, then frees it', async () => {
    const anchor = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor) });
    const blobs = new Map<string, Blob>();
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blobs.set('blob:1', b as Blob);
      return 'blob:1';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    downloadBlob('name,cost', 'prices.csv', 'text/csv');

    expect(anchor).toMatchObject({ href: 'blob:1', download: 'prices.csv' });
    expect(anchor.click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:1');
    const blob = blobs.get('blob:1')!;
    expect(blob.type).toBe('text/csv');
    expect(await blob.text()).toBe('name,cost');
    create.mockRestore();
    revoke.mockRestore();
  });
});
