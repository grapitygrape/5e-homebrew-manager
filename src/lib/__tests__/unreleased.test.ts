/**
 * The pages of the newer features (state/unreleased.svelte.ts): one that isn't
 * released goes home outside a dev build, and opens in one.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { isRedirect } from '@sveltejs/kit';
import { RELEASED, type Feature } from '../state/unreleased.svelte.ts';

/** A page module, typed loosely: each route's load takes its own event type. */
type PageModule = { load: (event: never) => unknown };

const PAGES: Record<string, [Feature, () => Promise<PageModule>]> = {
  '/build': ['build', () => import('../../routes/build/+page.ts')],
  '/foundry': ['browse', () => import('../../routes/foundry/+page.ts')],
  '/files/foundry': ['send', () => import('../../routes/files/foundry/+page.ts')],
  '/reference/foundry': ['schema', () => import('../../routes/reference/foundry/+page.ts')],
};

/** Where a page's load sends you in a dev or a release build; '' when it opens. */
async function lands(page: string, dev: boolean): Promise<string> {
  vi.stubEnv('DEV', dev);
  vi.resetModules();
  const { load } = await PAGES[page][1]();
  try {
    await load({} as never);
  } catch (e) {
    if (isRedirect(e)) return e.location;
    throw e;
  }
  return '';
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('unreleased pages', () => {
  for (const page of Object.keys(PAGES)) {
    it(`${page} opens in a dev build, and in a release build once it is released`, async () => {
      expect(await lands(page, false)).toBe(RELEASED.has(PAGES[page][0]) ? '' : '/');
      expect(await lands(page, true)).toBe('');
    });
  }
});
