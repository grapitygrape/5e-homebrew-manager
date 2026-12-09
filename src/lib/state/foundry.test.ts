/**
 * The Foundry bridge store's contract: one polling loop feeds reactive status
 * and both auto-sync hooks (replacement rules and Neptunium settings), pauses
 * while hidden, and cleans up cleanly on stop.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { FoundryStatus } from '#lib/api/index.ts';

const getFoundryStatus = vi.fn<(signal?: AbortSignal) => Promise<FoundryStatus>>();
const getSupersessions = vi.fn();
const sendRulesToFoundry = vi.fn();
const sendNeptuniumSettings = vi.fn();
const sendImporterName = vi.fn();
const pingFoundry = vi.fn();

vi.mock('#lib/api/index.ts', () => ({
  getFoundryStatus,
  getSupersessions,
  sendRulesToFoundry,
  sendNeptuniumSettings,
  sendImporterName,
  pingFoundry,
}));

const { _resetRadioactive, loadRadioactiveName } = await import('./radioactive.svelte.ts');

const {
  EMPTY_STATUS,
  foundry,
  refreshFoundryStatus,
  resetFoundryState,
  resyncRules,
  startFoundryBridge,
  testFoundryConnection,
  isFoundryUp,
} = await import('./foundry.svelte.ts');

function makeClient(overrides: Partial<BridgeClientInfo> = {}): BridgeClientInfo {
  return {
    clientId: 'client-1',
    world: 'Test World',
    worldId: 'test-world',
    system: 'dnd5e',
    systemVersion: '4.0.0',
    foundryVersion: '12.331',
    user: 'Gamemaster',
    connectedAt: 1,
    origin: 'http://localhost:30000',
    moduleVersion: '1.5.0',
    features: [BRIDGE_FEATURES.rules, BRIDGE_FEATURES.neptunium],
    ...overrides,
  };
}

function makeStatus(clients: BridgeClientInfo[] = []): FoundryStatus {
  return {
    connected: clients.length > 0,
    clients,
    allowedOrigins: [],
    refused: [],
  };
}

const SAMPLE_SUPERSESSIONS = {
  fileExists: true,
  rows: [
    {
      prop: 'spell',
      source: 'PHB',
      hash: 'shield_phb',
      displayName: 'Shield',
      replacedBy: [{ uid: 'deflection|hb', prop: 'spell' }],
    },
  ],
};

function makeFakeDocument(initialHidden = false) {
  let hidden = initialHidden;
  const listeners = new Set<() => void>();
  return {
    get hidden() {
      return hidden;
    },
    setHidden(next: boolean) {
      hidden = next;
      for (const fn of listeners) fn();
    },
    addEventListener(event: string, fn: () => void) {
      if (event === 'visibilitychange') listeners.add(fn);
    },
    removeEventListener(event: string, fn: () => void) {
      if (event === 'visibilitychange') listeners.delete(fn);
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  resetFoundryState();
  getFoundryStatus.mockReset().mockResolvedValue(makeStatus());
  getSupersessions.mockReset().mockResolvedValue(SAMPLE_SUPERSESSIONS);
  sendRulesToFoundry.mockReset().mockResolvedValue({ ok: true });
  sendNeptuniumSettings.mockReset().mockResolvedValue({ ok: true });
  sendImporterName.mockReset().mockResolvedValue({ ok: true });
  _resetRadioactive(null);
});

afterEach(() => {
  resetFoundryState();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('foundry store', () => {
  it('starts unloaded with EMPTY_STATUS and updates on refresh', async () => {
    expect(foundry.loaded).toBe(false);
    expect(foundry.status).toEqual(EMPTY_STATUS);

    const world = makeClient();
    getFoundryStatus.mockResolvedValueOnce(makeStatus([world]));

    const status = await refreshFoundryStatus();
    expect(foundry.loaded).toBe(true);
    expect(status.connected).toBe(true);
    expect(foundry.status.clients).toEqual([world]);
  });

  it('turns status fetch failures into disconnected status with error text', async () => {
    getFoundryStatus.mockRejectedValueOnce(new Error('bridge offline'));

    const status = await refreshFoundryStatus();
    expect(foundry.loaded).toBe(true);
    expect(status.connected).toBe(false);
    expect(status.error).toBe('bridge offline');
    expect(foundry.status.error).toBe('bridge offline');
  });

  it('polls on one interval, pauses while hidden, and resumes on visibilitychange without stacking timers', async () => {
    const fakeDoc = makeFakeDocument(false);
    vi.stubGlobal('document', fakeDoc);

    const stop = startFoundryBridge(5000);
    await vi.advanceTimersByTimeAsync(0);
    expect(getFoundryStatus).toHaveBeenCalledTimes(1);
    expect(fakeDoc.listenerCount).toBe(1);

    // One interval passes -> second poll.
    await vi.advanceTimersByTimeAsync(5000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(2);

    // Hide the tab: no further polls while hidden.
    fakeDoc.setHidden(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(2);

    // Show the tab: polls immediately once, then returns to 5s cadence.
    fakeDoc.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(getFoundryStatus).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(5000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(4);

    // Rapid visibility toggle doesn't create duplicate timers.
    fakeDoc.setHidden(true);
    fakeDoc.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(getFoundryStatus).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(5000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(6);

    stop();
    expect(fakeDoc.listenerCount).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(6);
  });

  it('replaces any previous loop when startFoundryBridge is called again', async () => {
    const fakeDoc = makeFakeDocument(false);
    vi.stubGlobal('document', fakeDoc);

    startFoundryBridge(5000);
    await vi.advanceTimersByTimeAsync(0);
    expect(getFoundryStatus).toHaveBeenCalledTimes(1);

    const stopSecond = startFoundryBridge(5000);
    await vi.advanceTimersByTimeAsync(0);
    expect(getFoundryStatus).toHaveBeenCalledTimes(2);
    expect(fakeDoc.listenerCount).toBe(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(getFoundryStatus).toHaveBeenCalledTimes(3);

    stopSecond();
  });

  it('syncs rules once per connection, retries failures, and re-sends on resyncRules()', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = makeClient({ clientId: 'c1', features: [BRIDGE_FEATURES.rules] });
    getFoundryStatus.mockResolvedValue(makeStatus([world]));

    // First send fails -> stays unsent.
    sendRulesToFoundry.mockRejectedValueOnce(new Error('timeout'));
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendRulesToFoundry).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();

    // Next poll retries and succeeds.
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendRulesToFoundry).toHaveBeenCalledTimes(2);

    // Subsequent poll does not re-send to the same clientId.
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendRulesToFoundry).toHaveBeenCalledTimes(2);

    // resyncRules() pushes again after Save.
    await resyncRules();
    expect(sendRulesToFoundry).toHaveBeenCalledTimes(3);

    warn.mockRestore();
  });

  it('syncs Neptunium settings once per connection and does not retry failed worlds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const withNep = makeClient({
      clientId: 'c-nep',
      features: [BRIDGE_FEATURES.neptunium],
    });
    const withoutNep = makeClient({
      clientId: 'c-plain',
      features: [BRIDGE_FEATURES.open],
    });
    getFoundryStatus.mockResolvedValue(makeStatus([withNep, withoutNep]));

    sendNeptuniumSettings.mockRejectedValueOnce(new Error('Neptunium not installed'));
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendNeptuniumSettings).toHaveBeenCalledTimes(1);
    expect(sendNeptuniumSettings).toHaveBeenCalledWith('c-nep');

    // Does not retry c-nep on the next poll.
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendNeptuniumSettings).toHaveBeenCalledTimes(1);

    // A reconnect with a new clientId gets synced once.
    const reconnected = makeClient({
      clientId: 'c-nep-2',
      features: [BRIDGE_FEATURES.neptunium],
    });
    getFoundryStatus.mockResolvedValue(makeStatus([reconnected]));
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendNeptuniumSettings).toHaveBeenCalledTimes(2);
    expect(sendNeptuniumSettings).toHaveBeenLastCalledWith('c-nep-2');

    warn.mockRestore();
  });
});

describe('importer name sync', () => {
  it('sends nothing while the name is Neptunium, then the gist name once per world, and again when it changes', async () => {
    const world = makeClient({ clientId: 'c-name', features: [BRIDGE_FEATURES.name] });
    const old = makeClient({ clientId: 'c-old', features: [BRIDGE_FEATURES.neptunium] });
    getFoundryStatus.mockResolvedValue(makeStatus([world, old]));

    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendImporterName).not.toHaveBeenCalled();

    await loadRadioactiveName(async () => ({ radioactive: 'Plutonium' }));
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendImporterName.mock.calls).toEqual([['c-name', 'Plutonium']]);

    await loadRadioactiveName(async () => ({}));
    await refreshFoundryStatus();
    await vi.advanceTimersByTimeAsync(0);
    expect(sendImporterName).toHaveBeenLastCalledWith('c-name', 'Neptunium');
  });
});

describe('testFoundryConnection', () => {
  beforeEach(() => {
    vi.useRealTimers();
    pingFoundry.mockReset().mockResolvedValue(undefined);
  });

  it('polls now and pings the world connected from the URL', async () => {
    getFoundryStatus.mockResolvedValueOnce(makeStatus([makeClient()]));
    const verdict = await testFoundryConnection(['http://localhost:30000/game']);
    expect(getFoundryStatus).toHaveBeenCalled();
    expect(pingFoundry).toHaveBeenCalledWith('client-1');
    expect(verdict.tone).toBe('ok');
    expect(foundry.status.clients).toHaveLength(1);
  });

  it('reports a connected world that does not answer the ping', async () => {
    getFoundryStatus.mockResolvedValueOnce(makeStatus([makeClient()]));
    pingFoundry.mockRejectedValueOnce(new Error('timed out'));
    const verdict = await testFoundryConnection(['http://localhost:30000']);
    expect(verdict.tone).toBe('warning');
    expect(verdict.text).toContain('timed out');
  });

  it('probes Foundry when no world is connected from the URL', async () => {
    getFoundryStatus.mockResolvedValueOnce({
      ...makeStatus(),
      allowedOrigins: ['http://foundry.lan:30000'],
    });
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    const verdict = await testFoundryConnection(['http://foundry.lan:30000']);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://foundry.lan:30000',
      expect.objectContaining({ mode: 'no-cors' }),
    );
    expect(pingFoundry).not.toHaveBeenCalled();
    expect(verdict.tone).toBe('error');
  });
});

describe('isFoundryUp', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('probes the origin of the URL without polling the bridge', async () => {
    getFoundryStatus.mockClear();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal('fetch', fetchMock);
    expect(await isFoundryUp('https://roll.example.com/game')).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://roll.example.com',
      expect.objectContaining({ mode: 'no-cors' }),
    );
    expect(getFoundryStatus).not.toHaveBeenCalled();
  });

  it('reports a server that does not answer as down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    expect(await isFoundryUp('http://foundry.lan:30000')).toBe(false);
  });

  it('does not ask for an invalid URL', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await isFoundryUp('not a url')).toBe(null);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
