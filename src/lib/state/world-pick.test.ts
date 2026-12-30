/**
 * Which world Send to Foundry sends to: a lone one, unless another has been
 * seen; a chosen one until another is chosen, through a reload that gives it
 * a new client id.
 */
import { describe, expect, it } from 'vitest';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import { WorldPick, worldKey, worldOf } from './world-pick.svelte.ts';

const client = (clientId: string, worldId: string, origin = 'http://localhost:30000') =>
  ({ clientId, worldId, origin, world: worldId }) as BridgeClientInfo;
const test = client('t1', 'test');
const live = client('l1', 'live', 'http://localhost:30001');

const HERE = 'http://localhost:30000';
const THERE = 'https://table.example';
/** With the id the bridge keeps in the world. */
const own = (clientId: string, worldUid: string, origin = HERE) => ({ ...client(clientId, 'test', origin), worldUid });

describe('what a world is kept under', () => {
  it('is the same at two addresses, and tells apart two installs that call theirs the same', () => {
    expect(worldKey(own('a', 'one', HERE))).toBe(worldKey(own('b', 'one', THERE)));
    expect(worldKey(own('a', 'one', HERE))).not.toBe(worldKey(own('b', 'two', HERE)));
    // It says what its records were under at this address, and no other.
    expect(worldOf(own('a', 'one', THERE))).toEqual({ key: 'test|one', name: 'test', was: `test|${THERE}` });
  });

  it('is its address with an older bridge', () => {
    expect(worldOf(client('a', 'test'))).toEqual({ key: `test|${HERE}`, name: 'test' });
  });
});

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

  it('knows a world again once its bridge says its id, chosen or alone', () => {
    const now = own('t2', 'one');
    const chosen = new WorldPick();
    chosen.choose(test);
    expect(chosen.world([live, now])).toBe(now);
    const alone = new WorldPick();
    expect(alone.world([test])).toBe(test);
    expect(alone.world([now])).toBe(now);
    // Another install's at that address isn't it.
    chosen.choose(now);
    expect(chosen.world([own('t3', 'two')])).toBeUndefined();
  });
});
