/**
 * Which world Send to Foundry sends to: a lone one, unless another has been
 * seen; a chosen one until another is chosen, through a reload that gives it
 * a new client id.
 */
import { describe, expect, it } from 'vitest';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import { WorldPick } from './world-pick.svelte.ts';

const client = (clientId: string, worldId: string, origin = 'http://localhost:30000') =>
  ({ clientId, worldId, origin, world: worldId }) as BridgeClientInfo;
const test = client('t1', 'test');
const live = client('l1', 'live', 'http://localhost:30001');

describe('WorldPick', () => {
  it('picks a lone world by itself, also when it comes back', () => {
    const pick = new WorldPick();
    expect(pick.world([test])).toBe(test);
    expect(pick.world([])).toBeUndefined();
    const back = client('t2', 'test');
    expect(pick.world([back])).toBe(back);
    expect(pick.gone([])).toBeNull();
  });

  it('never moves on to another world by itself', () => {
    const pick = new WorldPick();
    expect(pick.world([test, live])).toBeUndefined();
    expect(pick.world([live])).toBeUndefined();
    const alone = new WorldPick();
    expect(alone.world([test])).toBe(test);
    expect(alone.world([live])).toBeUndefined();
  });

  it('keeps the chosen world while it reloads, and knows it again', () => {
    const pick = new WorldPick();
    pick.choose(test);
    expect(pick.world([test, live])).toBe(test);
    expect(pick.world([live])).toBeUndefined();
    expect(pick.gone([live])).toBe(test);
    const back = client('t2', 'test');
    expect(pick.world([live, back])).toBe(back);
    expect(pick.gone([live, back])).toBeNull();
    // The same world name on another server is another world.
    expect(pick.world([client('t3', 'test', 'http://localhost:30002')])).toBeUndefined();
    pick.choose(live);
    expect(pick.world([live, back])).toBe(live);
  });
});
