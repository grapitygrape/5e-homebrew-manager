/**
 * The answer route on Prepare for Foundry, and the waiting request's paste
 * box, rendered server-side. Pins that desktop gets Install skill, that the
 * route stays open until the first answer, and that the box takes a dropped
 * reply file.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { IntakeCallMeta } from '#lib/engine/intake/index.ts';
import AnswerRoute from './AnswerRoute.svelte';
import WaitingCall from './WaitingCall.svelte';
import { hasAction } from '#lib/__tests__/actions.ts';

const MESSAGE = 'Run the homebrew intake on "Me; Brew.json".';

function route(over: { answered?: number; desktop?: boolean; home?: string } = {}) {
  return render(AnswerRoute, {
    props: { message: MESSAGE, answered: 0, desktop: false, ...over },
  }).body.replace(/<!--[\s\S]*?-->/g, '');
}

describe('AnswerRoute', () => {
  it('desktop offers install, web does not', () => {
    const desktop = route({ desktop: true, home: 'C:/Users/x' });
    expect(hasAction(desktop, 'install-skill')).toBe(true);
    expect(hasAction(desktop, 'download-skill')).toBe(true);
    const web = route({ desktop: false });
    expect(hasAction(web, 'install-skill')).toBe(false);
    expect(hasAction(web, 'download-skill')).toBe(true);
  });

  it('is open until the first answer, collapsed after', () => {
    const first = route({ answered: 0 });
    expect(first).toContain(MESSAGE);
    expect(hasAction(first, 'copy-agent-line')).toBe(true);
    expect(first).toMatch(/<details[^>]*\sopen/);
    const later = route({ answered: 2 });
    expect(later).not.toMatch(/<details[^>]*\sopen/);
    expect(later).toContain('<summary');
  });
});

describe('WaitingCall', () => {
  it('paste box takes a dropped reply file', () => {
    const call = { id: 'c1', label: 'Call 1', records: [], promptTokens: 0 } as unknown as IntakeCallMeta;
    const body = render(WaitingCall, {
      props: { call, oncopy() {}, onsend() {}, onsave() {} },
    }).body.replace(/<!--[\s\S]*?-->/g, '');
    expect(hasAction(body, 'drop-reply')).toBe(true);
  });
});
