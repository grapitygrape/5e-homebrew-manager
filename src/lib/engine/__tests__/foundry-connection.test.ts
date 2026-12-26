/**
 * Tests for the Foundry module's connection helpers. Imports the module's own
 * lib/connection.js, like foundry-match.test.ts does, so the shipped code is
 * what's tested.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  BACKOFF,
  DEFAULT_MANAGER_URLS,
  REFUSED_RETRY_MS,
  aggregateStatus,
  parseManagerUrls,
  readProbe,
  retryDelay,
} from '../../../../foundry-homebrew-bridge/scripts/lib/connection.js';

describe('parseManagerUrls', () => {
  it('reads the default as the desktop app, then the dev server', () => {
    expect(parseManagerUrls(DEFAULT_MANAGER_URLS)).toEqual([
      'http://localhost:5051',
      'http://localhost:5173',
    ]);
  });

  it('splits on commas or spaces, trims slashes, drops duplicates and junk', () => {
    expect(
      parseManagerUrls(
        ' http://a:1/ ,http://b:2//\nhttp://A:1  ftp://c localhost:9 ,, ',
      ),
    ).toEqual(['http://a:1', 'http://b:2']);
  });

  it('is empty for nothing', () => {
    expect(parseManagerUrls('')).toEqual([]);
    expect(parseManagerUrls(undefined)).toEqual([]);
  });
});

describe('aggregateStatus', () => {
  it('is connected when any manager is, however the others are doing', () => {
    expect(aggregateStatus(['offline', 'connected'])).toBe('connected');
    expect(aggregateStatus(['refused', 'busy'])).toBe('busy');
  });

  it('surfaces a refusal over a manager that just isn’t running', () => {
    expect(aggregateStatus(['offline', 'refused'])).toBe('refused');
  });

  it('is disconnected with no connections', () => {
    expect(aggregateStatus([])).toBe('disconnected');
  });
});

describe('retryDelay', () => {
  it('backs off for a manager that isn’t running, up to the cap', () => {
    expect(retryDelay('offline', 1)).toBe(BACKOFF[0]);
    expect(retryDelay('offline', 3)).toBe(BACKOFF[2]);
    expect(retryDelay('offline', 99)).toBe(BACKOFF.at(-1));
  });

  it('retries a refusal quickly, so Allow takes effect within seconds', () => {
    expect(retryDelay('refused', 50)).toBe(REFUSED_RETRY_MS);
  });
});

describe('readProbe', () => {
  it('tells refused from offline', () => {
    expect(
      readProbe({ status: 403, body: { message: 'Origin x is not allowed.' } }),
    ).toEqual({ kind: 'refused', message: 'Origin x is not allowed.' });
    expect(readProbe({ error: 'Failed to fetch' })).toEqual({
      kind: 'offline',
      message: 'Failed to fetch',
    });
  });

  it('reads a reachable manager as ok and anything else as an error', () => {
    expect(readProbe({ status: 200, body: {} }).kind).toBe('ok');
    expect(readProbe({ status: 500, body: null })).toEqual({
      kind: 'error',
      message: 'HTTP 500',
    });
  });
});

describe("an answer that can't be delivered", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is reported when a proxy turns it away, which the browser shows as a failed fetch', async () => {
    const on: Record<string, (e: { data: string }) => void> = {};
    const posts: { requestId?: string; ok?: boolean; error?: string }[] = [];
    vi.stubGlobal('Hooks', { on() {}, once() {}, call() {}, callAll() {} });
    vi.stubGlobal('window', { location: { origin: 'http://localhost:30000' }, addEventListener() {} });
    vi.stubGlobal('game', {
      settings: { get: () => 'http://manager.test' },
      modules: new Map(),
      packs: [],
      i18n: { localize: (k: string) => k, format: (k: string) => k },
    });
    vi.stubGlobal(
      'EventSource',
      class {
        addEventListener(name: string, fn: (e: { data: string }) => void) {
          on[name] = fn;
        }
        close() {}
      },
    );
    vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
      if (!url.endsWith('/api/foundry/result')) return { ok: true, status: 200 };
      posts.push(JSON.parse(init!.body!));
      if (posts.length === 1) throw new TypeError('Failed to fetch');
      return { ok: true, status: 200 };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bridge = await import('../../../../foundry-homebrew-bridge/scripts/bridge.js');
    bridge.connect();
    on.hello({ data: '{"clientId":"c1"}' });
    on.command({ data: '{"requestId":"r1","action":"ping"}' });
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toMatchObject({ requestId: 'r1', ok: false, error: 'HM-BRIDGE.err-answer-lost' });
    bridge.disconnect();
  });
});
