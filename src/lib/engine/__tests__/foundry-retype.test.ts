/**
 * Swapping an item for a replacement of another type happens after it lands
 * (foundry-homebrew-bridge/scripts/intercept.js, RETYPING). While the bridge
 * imports, the swap waits for the importer, so a list send's price patch lands
 * on the replacement rather than on the original about to be deleted.
 */
import { describe, expect, it, vi } from 'vitest';
import { createRetypes } from '../../../../foundry-homebrew-bridge/scripts/lib/retype.js';

const doc = (uuid: string) => ({ uuid });

describe('createRetypes', () => {
  it('hands a marked swap over once, and nothing for a token it never made', () => {
    const retypes = createRetypes<{ name: string }>();
    const token = retypes.mark({ name: 'Caltrops' });
    expect(retypes.take(token)).toEqual({ name: 'Caltrops' });
    expect(retypes.take(token)).toBeNull();
    expect(retypes.take('from-another-client')).toBeNull();
    expect(retypes.take(undefined)).toBeNull();
  });

  it('swaps at once when nothing holds it, as for a drag onto a sheet', () => {
    const retypes = createRetypes();
    const run = vi.fn(async () => doc('Actor.a.Item.new'));
    retypes.landed('Actor.a.Item.old', run);
    expect(run).toHaveBeenCalledOnce();
  });

  it('waits during a send until the importer asks, then gives the replacement', async () => {
    const retypes = createRetypes();
    const replacement = doc('Actor.a.Item.new');
    const run = vi.fn(async () => replacement);
    const plain = doc('Actor.a.Item.rope');

    await retypes.hold(async () => {
      retypes.landed('Actor.a.Item.old', run);
      expect(run).not.toHaveBeenCalled();
      expect(await retypes.settle(doc('Actor.a.Item.old'))).toBe(replacement);
      expect(await retypes.settle(plain)).toBe(plain);
    });
    expect(run).toHaveBeenCalledOnce();
  });

  it('runs a swap nobody asked for when the send ends', async () => {
    const retypes = createRetypes();
    const run = vi.fn(async () => doc('Actor.a.Item.new'));
    await retypes.hold(async () => {
      retypes.landed('Actor.a.Item.old', run);
    });
    expect(run).toHaveBeenCalledOnce();
  });
});
