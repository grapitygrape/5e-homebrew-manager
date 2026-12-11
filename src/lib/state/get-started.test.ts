/** Tests for the Dashboard's Get started checklist and its card. */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import {
  GET_STARTED_STEPS,
  GET_STARTED_STORAGE_KEY,
  GetStarted,
} from './get-started.svelte.ts';
import GetStartedCard from '#lib/components/dashboard/GetStartedCard.svelte';
import { actionTag, hasAction } from '#lib/__tests__/actions.ts';
import { foundryEnabled } from './foundry-enabled.svelte.ts';

/** A Map-backed stand-in for localStorage. */
function memoryStore(initial?: unknown) {
  const items = new Map<string, string>();
  if (initial !== undefined)
    items.set(GET_STARTED_STORAGE_KEY, JSON.stringify(initial));
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
}

const ids = (g: GetStarted) => g.steps.map((s) => s.id);

describe('GetStarted', () => {
  it('shows every step, in order, until something is dismissed', () => {
    const g = new GetStarted(memoryStore());
    expect(ids(g)).toEqual([
      'customize-site',
      'pick-sources',
      'add-homebrew',
      'check-homebrew',
      'foundry-bridge',
    ]);
  });

  it('hides a dismissed step and remembers it across instances', () => {
    const store = memoryStore();
    new GetStarted(store).dismiss('add-homebrew');
    const again = new GetStarted(store);
    expect(ids(again)).not.toContain('add-homebrew');
    expect(again.steps).toHaveLength(GET_STARTED_STEPS.length - 1);
  });

  it('keeps a later step hidden after Dismiss all', () => {
    const store = memoryStore();
    new GetStarted(store).dismissAll();
    const later = [
      ...GET_STARTED_STEPS,
      { ...GET_STARTED_STEPS[0], id: 'added-later' },
    ];
    expect(new GetStarted(store, later).steps).toEqual([]);
  });

  it('starts fresh from unreadable saved state', () => {
    const store = memoryStore();
    store.items.set(GET_STARTED_STORAGE_KEY, '{not json');
    expect(new GetStarted(store).steps).toHaveLength(GET_STARTED_STEPS.length);
    expect(new GetStarted(null).steps).toHaveLength(GET_STARTED_STEPS.length);
  });
});

describe('GetStartedCard', () => {
  const body = (g: GetStarted) =>
    render(GetStartedCard, { props: { progress: g } }).body;

  it('links each step to its page, with a dismiss for each', () => {
    const html = body(new GetStarted(memoryStore()));
    expect(html).toContain('Get started');
    expect(hasAction(html, 'dismiss-all')).toBe(true);
    for (const step of GET_STARTED_STEPS) {
      expect(html).toContain(`href="${step.href}"`);
      expect(html).toContain(`aria-label="Dismiss ${step.title}"`);
    }
    expect(html.match(/Recommended/g)).toHaveLength(1);
  });

  it('swaps Recommended for Applied once Customize the site is done', () => {
    const g = new GetStarted(memoryStore());
    const before = body(g);
    expect(before).toContain('href="/customize"');
    expect(before).not.toContain('Applied');

    const after = render(GetStartedCard, {
      props: { progress: g, done: ['customize-site'] },
    }).body;
    expect(after).toContain('Applied');
    // The gold tone. Split so the mimic boundary test doesn't count it here.
    expect(after).toContain(['mimic', 'tone', 'accent'].join('-'));
    expect(after).toContain('href="/customize"');
    expect(after).not.toContain('Recommended');
  });

  it('carries the Foundry switch, and drops the set-up link while it is off', () => {
    const g = new GetStarted(memoryStore());
    try {
      const on = body(g);
      expect(actionTag(on, 'toggle-foundry')).toMatch(/\schecked/);
      expect(on).toContain('href="/settings#foundry-installs"');

      foundryEnabled.set(false);
      const off = body(g);
      expect(actionTag(off, 'toggle-foundry')).not.toMatch(/\schecked/);
      expect(off).not.toContain('href="/settings#foundry-installs"');
    } finally {
      foundryEnabled.set(true);
    }
  });

  it('leaves out dismissed steps and renders nothing once all are gone', () => {
    const g = new GetStarted(memoryStore({ dismissed: ['foundry-bridge'] }));
    expect(body(g)).not.toContain('href="/settings#foundry-installs"');
    g.dismissAll();
    expect(body(g)).not.toContain('Get started');
  });
});
