/** Tests for when the Parser shows its Foundry icon tab. */
import { describe, it, expect } from 'vitest';
import { showIconsTab } from './foundry-icons.svelte.ts';

describe('showIconsTab', () => {
  const found = { configured: true as const, root: 'r', icons: [] };

  it('needs a dev run, Foundry on, and a configured install', () => {
    expect(showIconsTab(true, true, found)).toBe(true);
    expect(showIconsTab(false, true, found)).toBe(false);
    expect(showIconsTab(true, false, found)).toBe(false);
    expect(showIconsTab(true, true, null)).toBe(false);
    expect(showIconsTab(true, true, { configured: false })).toBe(false);
  });

  it('still shows when the install is set but its icons folder is missing', () => {
    expect(
      showIconsTab(true, true, { configured: true, root: null, tried: ['x'] }),
    ).toBe(true);
  });
});
