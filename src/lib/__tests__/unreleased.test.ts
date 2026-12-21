/**
 * The pages a release build doesn't offer yet (state/unreleased.svelte.ts): their
 * addresses go home outside a dev build, and open in one.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { isRedirect } from '@sveltejs/kit';

/** A page module, typed loosely: each route's load takes its own event type. */
type PageModule = { load: (event: never) => unknown };

const PAGES: Record<string, () => Promise<PageModule>> = {
  '/build': () => import('../../routes/build/+page.ts'),
  '/foundry': () => import('../../routes/foundry/+page.ts'),
  '/files/foundry-prep': () => import('../../routes/files/foundry-prep/+page.ts'),
  '/reference/foundry': () => import('../../routes/reference/foundry/+page.ts'),
};

/** Where a page's load sends you in a dev or a release build; '' when it opens. */
async function lands(page: string, dev: boolean): Promise<string> {
  vi.stubEnv('DEV', dev);
  vi.resetModules();
  const { load } = await PAGES[page]();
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
    it(`${page} goes home in a release build and opens in a dev build`, async () => {
      expect(await lands(page, false)).toBe('/');
      expect(await lands(page, true)).toBe('');
    });
  }
});
