/** Tests for the switch that hides unreleased features in a dev build. */
import { describe, it, expect } from 'vitest';
import { isRedirect } from '@sveltejs/kit';
import {
  HIDE_UNRELEASED_STORAGE_KEY,
  Unreleased,
  featurePage,
  type Feature,
} from './unreleased.svelte.ts';

function memoryStore(value?: string) {
  const items = new Map<string, string>();
  if (value !== undefined) items.set(HIDE_UNRELEASED_STORAGE_KEY, value);
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
}

describe('Unreleased', () => {
  const none = new Set<Feature>();

  it('shows them in a dev build until hidden, and stays hidden over a restart', () => {
    const store = memoryStore();
    const dev = new Unreleased(true, store, none);
    expect(dev.on).toBe(true);

    dev.hide(true);
    expect(dev.on).toBe(false);
    expect(new Unreleased(true, store, none).on).toBe(false);

    dev.hide(false);
    expect(new Unreleased(true, store, none).on).toBe(true);
  });

  it('never shows them in a release build, whatever a dev build left behind', () => {
    expect(new Unreleased(false, memoryStore(), none).on).toBe(false);
    expect(new Unreleased(false, memoryStore('false'), none).on).toBe(false);
  });

  it('sends a hidden page home', () => {
    const hidden = new Unreleased(true, memoryStore('true'), none);
    let to = '';
    try {
      featurePage('send', hidden.shows('send'));
    } catch (e) {
      if (!isRedirect(e)) throw e;
      to = e.location;
    }
    expect(to).toBe('/');
  });

  it('shows a released one in every build, also with the others hidden, and no other', () => {
    for (const dev of [true, false]) {
      const app = new Unreleased(dev, memoryStore('true'), new Set<Feature>(['schema']));
      expect(app.shows('schema')).toBe(true);
      expect(app.shows('send')).toBe(false);
    }
    expect(new Unreleased(true, memoryStore(), none).shows('send')).toBe(true);
  });
});
