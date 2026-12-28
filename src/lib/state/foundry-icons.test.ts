/** Tests for loading the index of Foundry's icons. */
import { describe, it, expect } from 'vitest';
import { FoundryIcons } from './foundry-icons.svelte.ts';

describe('FoundryIcons.load', () => {
  const found = {
    configured: true as const,
    root: 'r',
    icons: ['icons/a.webp'],
  };

  it('asks again after an unconfigured answer or a failed fetch', async () => {
    const icons = new FoundryIcons();
    await icons.load(async () => ({ configured: false }));
    await icons.load(async () => {
      throw new Error('offline');
    });
    await icons.load(async () => found);
    expect(icons.index).toEqual(found);
  });

  it('keeps a found index without fetching again', async () => {
    const icons = new FoundryIcons();
    await icons.load(async () => found);
    let fetched = false;
    await icons.load(async () => {
      fetched = true;
      return { configured: false };
    });
    expect(fetched).toBe(false);
    expect(icons.index).toEqual(found);
  });
});
