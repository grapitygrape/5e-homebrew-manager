/**
 * The id a world keeps for itself, so the manager knows it at any address
 * (foundry-homebrew-bridge/scripts/world-uid.js), and the bridge saying it
 * when it connects. The pretend server refuses an id it has, takes two settings
 * by one key, and a client only knows the settings it loaded with, as in
 * Foundry 14.371.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ensureWorldUid } from '../../../../foundry-homebrew-bridge/scripts/world-uid.js';
import {
  connect,
  disconnect,
} from '../../../../foundry-homebrew-bridge/scripts/bridge.js';

const KEY = 'foundry-homebrew-bridge.world-uid';
type Doc = { _id: string; key: string; value: string; user: string | null };
type Client = { ensure: typeof ensureWorldUid; connect: typeof connect };

/** The world's settings on the server. */
let server: Doc[];
/** What each connection said of itself. */
let said: URLSearchParams[];
let streams: {
  on: Record<string, (e: { data: string }) => void>;
  closed: boolean;
}[];
let made: number;
let allowed: boolean;
let posts: { requestId?: string }[];

const uids = () => said.map((p) => p.get('worldUid'));
const settings: Record<string, string> = {
  'manager-url': 'http://manager.test',
};

beforeEach(() => {
  vi.resetModules();
  server = [];
  said = [];
  streams = [];
  posts = [];
  made = 0;
  allowed = true;
  const cls = {
    canUserCreate: () => allowed,
    database: {
      get: async (_cls: unknown, { query }: { query: { key: string } }) => {
        const found = server.filter((d) => d.key === query.key);
        // Long enough for another client to ask before this one knows.
        await new Promise((go) => setTimeout(go, 5));
        return found.map((d) => ({
          id: d._id,
          user: d.user,
          value: JSON.parse(d.value) as string,
        }));
      },
    },
    create: async (data: Partial<Doc>, { keepId = false } = {}) => {
      const _id = keepId ? data._id! : `r${String(made).padStart(15, '0')}`;
      if (server.some((d) => d._id === _id))
        throw new Error(`The _id [${_id}] already exists`);
      if (!/^[a-zA-Z0-9]{16}$/.test(_id)) throw new Error('not an id');
      server.push({ ...(data as Doc), user: data.user ?? null, _id });
    },
  };
  vi.stubGlobal('foundry', {
    utils: { randomID: () => `uid${String(++made).padStart(13, '0')}` },
    documents: { Setting: { implementation: cls } },
  });
  vi.stubGlobal('game', {
    user: { isGM: true, name: 'gm' },
    users: { activeGM: { isSelf: true } },
    world: { id: 'greyhollow', title: 'Greyhollow' },
    modules: new Map(),
    i18n: { localize: (key: string) => key, format: (key: string) => key },
    settings: {
      // What was there when this client loaded: nothing.
      get: (_module: string, key: string) => settings[key] ?? '',
      set: async (_module: string, _key: string, value: string) => {
        await cls.create({ key: KEY, value: JSON.stringify(value) });
      },
    },
  });
  vi.stubGlobal('Hooks', { callAll() {} });
  vi.stubGlobal('window', { location: { origin: 'http://localhost:30000' } });
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    if (url.endsWith('/result')) posts.push(JSON.parse(init.body));
    return { ok: true };
  });
  vi.stubGlobal(
    'EventSource',
    class {
      stream = { on: {}, closed: false } as (typeof streams)[number];
      constructor(url: string) {
        said.push(new URL(url).searchParams);
        streams.push(this.stream);
      }
      addEventListener(name: string, fn: (e: { data: string }) => void) {
        this.stream.on[name] = fn;
      }
      close() {
        this.stream.closed = true;
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  disconnect();
  vi.unstubAllGlobals();
});

/** A browser tab of its own: nothing it remembers is another's. */
async function tab(): Promise<Client> {
  vi.resetModules();
  const uid =
    await import('../../../../foundry-homebrew-bridge/scripts/world-uid.js');
  const bridge =
    await import('../../../../foundry-homebrew-bridge/scripts/bridge.js');
  return { ensure: uid.ensureWorldUid, connect: bridge.connect };
}

it('two GM clients that load together make one id and both say it', async () => {
  const tabs = [await tab(), await tab()];
  await Promise.all(
    tabs.map(async (t) => {
      await t.ensure();
      t.connect();
    }),
  );
  expect(server).toHaveLength(1);
  const [uid] = uids();
  expect(uid).toMatch(/^uid/);
  expect(uids()).toEqual([uid, uid]);
});

it("reads it from the server: one made while this client loaded isn't in its own settings", async () => {
  server = [{ _id: 'zz', key: KEY, value: '"made-by-another"', user: null }];
  const t = await tab();
  await t.ensure();
  t.connect();
  expect(server).toHaveLength(1);
  expect(uids()).toEqual(['made-by-another']);
});

it('of two that are there already every client takes the same, whatever order they come in', async () => {
  const two = ['b', 'a'].map((id) => ({
    _id: id.repeat(16),
    key: KEY,
    value: `"uid-${id}"`,
    user: null,
  }));
  for (const docs of [two, two.toReversed()]) {
    server = docs;
    const t = await tab();
    await t.ensure();
    t.connect();
  }
  // The one Foundry's own settings give after a reload.
  expect(uids()).toEqual(['uid-a', 'uid-a']);
});

it("connects without one when it may not or can't be made", async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  allowed = false;
  const t = await tab();
  await t.ensure();
  t.connect();
  expect(server).toEqual([]);
  expect(uids()).toEqual(['']);
});

it('one made after it connected is said once nothing runs on that connection', async () => {
  allowed = false;
  const t = await tab();
  await t.ensure();
  t.connect();
  const [stream] = streams;
  stream.on.hello({ data: '{"clientId":"c1"}' });
  server = [{ _id: 'zz', key: KEY, value: '"late"', user: null }];
  // Two commands: the second is still running when the first is done.
  let finish = () => {};
  const slow = new Promise<void>((go) => (finish = go));
  vi.stubGlobal('fromUuid', async (uuid: string) => {
    if (uuid === 'slow') await slow;
    return null;
  });
  const ask = (requestId: string, uuid: string) =>
    stream.on.command({
      data: JSON.stringify({ requestId, action: 'open', uuid }),
    });
  ask('one', 'slow');
  ask('two', 'quick');
  await t.ensure();
  await vi.waitFor(() => expect(posts).toHaveLength(1));
  expect([streams.length, stream.closed]).toEqual([1, false]);
  vi.useFakeTimers();
  finish();
  // A send is several commands, with the manager at work in between.
  await vi.advanceTimersByTimeAsync(4_000);
  ask('three', 'quick');
  await vi.advanceTimersByTimeAsync(4_000);
  expect(posts.map((p) => p.requestId)).toEqual(['two', 'one', 'three']);
  expect([streams.length, stream.closed]).toEqual([1, false]);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([streams.length, stream.closed]).toEqual([2, true]);
  expect(uids()).toEqual(['', 'late']);
});

it('one made between two commands of a send waits too', async () => {
  allowed = false;
  const t = await tab();
  await t.ensure();
  t.connect();
  const [stream] = streams;
  vi.stubGlobal('fromUuid', async () => null);
  stream.on.command({
    data: JSON.stringify({ requestId: 'one', action: 'open', uuid: 'quick' }),
  });
  await vi.waitFor(() => expect(posts).toHaveLength(1));
  server = [{ _id: 'zz', key: KEY, value: '"late"', user: null }];
  await t.ensure();
  expect([streams.length, stream.closed]).toEqual([1, false]);
});
