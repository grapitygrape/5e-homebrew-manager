/**
 * Shops became Lists; old /shops links still land on the same tool.
 */
import { describe, it, expect } from 'vitest';
import { isRedirect } from '@sveltejs/kit';
import { load } from './[...rest]/+page.ts';

const target = (rest: string): string => {
  try {
    load({ params: { rest } } as Parameters<typeof load>[0]);
  } catch (e) {
    if (isRedirect(e)) return e.location;
    throw e;
  }
  throw new Error('no redirect');
};

describe('/shops redirects', () => {
  it('sends the old section and its tabs to Lists', () => {
    expect(target('')).toBe('/lists');
    expect(target('lists')).toBe('/lists');
    expect(target('prices')).toBe('/lists/prices');
  });

  it('sends anything else under /shops to Lists', () => {
    expect(target('lists/extra')).toBe('/lists');
  });
});
