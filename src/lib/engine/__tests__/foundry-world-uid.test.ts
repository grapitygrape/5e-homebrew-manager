/**
 * The id a world keeps for itself, so the manager knows it at any address
 * (foundry-homebrew-bridge/scripts/world-uid.js), and the bridge saying it
 * when it connects.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  connectAgain,
  ensureWorldUid,
} from '../../../../foundry-homebrew-bridge/scripts/world-uid.js';
import {
  connect,
  disconnect,
} from '../../../../foundry-homebrew-bridge/scripts/bridge.js';

/** The world's settings, the same for every client. */
let saved: Record<string, string>;
/** What each connection said of itself. */
let said: URLSearchParams[];
let made: number;

/** The client of `user` (an id), with these GMs in the world, the one Foundry leaves things to first. */
function on(user: string, gms: string[], canSave = true) {
  const activeGM = gms.length ? { id: gms[0], isSelf: gms[0] === user } : null;
  vi.stubGlobal('game', {
    user: { id: user, isGM: true, name: user },
    users: { activeGM },
    world: { id: 'greyhollow', title: 'Greyhollow' },
    modules: new Map(),
    i18n: { localize: (key: string) => key },
    settings: {
      get: (_module: string, key: string) => saved[key] ?? '',
      set: async (_module: string, key: string, value: string) => {
        if (!canSave) throw new Error('lacks permission');
        saved[key] = value;
      },
    },
  });
}

beforeEach(() => {
  saved = { 'manager-url': 'http://manager.test' };
  said = [];
  made = 0;
  vi.stubGlobal('Hooks', { callAll() {} });
  vi.stubGlobal('foundry', {
    utils: { randomID: () => `id${String(++made).padStart(14, '0')}` },
  });
  vi.stubGlobal(
    'EventSource',
    class {
      constructor(url: string) {
        said.push(new URL(url).searchParams);
      }
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  disconnect();
  vi.unstubAllGlobals();
});

it('is made once, and said at every connection from then on', async () => {
  on('gm', ['gm']);
  await ensureWorldUid();
  connect();
  on('second', ['gm', 'second']);
  await ensureWorldUid();
  connect();
  expect(said.map((p) => p.get('worldUid'))).toEqual([
    'id00000000000001',
    'id00000000000001',
  ]);
});

it('is left to one GM, and another who connected before it connects again', async () => {
  on('second', ['gm', 'second']);
  await ensureWorldUid();
  connect();
  expect(said.map((p) => p.get('worldUid'))).toEqual(['']);
  on('gm', ['gm', 'second']);
  await ensureWorldUid();
  // Foundry tells every client; one that isn't connected (a player's) stays so.
  connectAgain();
  expect(said.at(-1)!.get('worldUid')).toBe('id00000000000001');
  disconnect();
  connectAgain();
  expect(said).toHaveLength(2);
});

it("connects without one when it can't be saved", async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  on('gm', ['gm'], false);
  await ensureWorldUid();
  connect();
  expect(said[0].get('worldUid')).toBe('');
});
