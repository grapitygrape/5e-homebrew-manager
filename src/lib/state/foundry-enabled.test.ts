/** Tests for the Foundry on/off switch's start-up value. */
import { describe, it, expect } from 'vitest';
import {
  FOUNDRY_ENABLED_STORAGE_KEY,
  FoundryEnabled,
} from './foundry-enabled.svelte.ts';

function memoryStore(value?: string) {
  const items = new Map<string, string>();
  if (value !== undefined) items.set(FOUNDRY_ENABLED_STORAGE_KEY, value);
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
}

describe('FoundryEnabled', () => {
  it('starts from the last value seen, so a restart with it off shows no Foundry UI', () => {
    expect(new FoundryEnabled(memoryStore()).on).toBe(true);
    expect(new FoundryEnabled(memoryStore('false')).on).toBe(false);

    const store = memoryStore();
    new FoundryEnabled(store).set(false);
    expect(new FoundryEnabled(store).on).toBe(false);
  });
});
