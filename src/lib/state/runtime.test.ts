/**
 * The runtime store asks the server what it can do once, and hands the
 * answer to views that wait on it. The desktop app never asks.
 */
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from 'vitest';
import type { RuntimeCapabilities } from '#lib/api/index.ts';

const getCapabilities = vi.fn<() => Promise<RuntimeCapabilities>>();

vi.mock('#lib/api/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/api/index.ts')>()),
  getCapabilities: () => getCapabilities(),
}));

const CONTAINER: RuntimeCapabilities = {
  runtime: 'container',
  pipeline: true,
  repos: false,
  localSite: false,
  foundryBridge: true,
  nativeDialogs: false,
  siteBrowserWindow: false,
  portableImport: false,
  containerMode: true,
};

/** A fresh store: it is a module singleton. */
async function freshRuntime() {
  vi.resetModules();
  return (await import('./runtime.svelte.ts')).runtime;
}

/** A promise the test resolves or rejects by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// The first import compiles the store and the whole api module, which under a
// full parallel run can take longer than one test's timeout. Each test still
// gets a fresh copy (freshRuntime); this only pays the compile up front.
beforeAll(async () => {
  await import('./runtime.svelte.ts');
}, 30_000);

beforeEach(() => {
  getCapabilities.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('runtime in a browser', () => {
  it('runs waiting work once the server answers, and later work at once', async () => {
    const answer = deferred<RuntimeCapabilities>();
    getCapabilities.mockReturnValue(answer.promise);
    const runtime = await freshRuntime();

    const first = vi.fn();
    runtime.whenKnown(first);
    expect(first).not.toHaveBeenCalled();
    expect(runtime.caps).toBeNull();

    answer.resolve(CONTAINER);
    await vi.waitFor(() => expect(first).toHaveBeenCalledWith(CONTAINER));
    expect(runtime.caps).toEqual(CONTAINER);

    const later = vi.fn();
    runtime.whenKnown(later);
    expect(later).toHaveBeenCalledWith(CONTAINER);
    expect(getCapabilities).toHaveBeenCalledTimes(1);
  });

  it('runs nothing for a view that went away before the answer', async () => {
    const answer = deferred<RuntimeCapabilities>();
    getCapabilities.mockReturnValue(answer.promise);
    const runtime = await freshRuntime();

    const fn = vi.fn();
    const cancel = runtime.whenKnown(fn);
    cancel();
    answer.resolve(CONTAINER);
    await runtime.hydrate();
    expect(fn).not.toHaveBeenCalled();
  });

  it('runs nothing when the server cannot say, and asks again next time', async () => {
    getCapabilities.mockRejectedValue(new Error('offline'));
    const runtime = await freshRuntime();

    const fn = vi.fn();
    runtime.whenKnown(fn);
    expect(await runtime.hydrate()).toBeNull();
    expect(fn).not.toHaveBeenCalled();

    getCapabilities.mockResolvedValueOnce(CONTAINER);
    expect(await runtime.hydrate()).toEqual(CONTAINER);
  });
});

describe('runtime in the desktop app', () => {
  it('knows at once, without asking', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const runtime = await freshRuntime();

    const fn = vi.fn();
    runtime.whenKnown(fn);
    expect(runtime.tauri).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0]).toMatchObject({
      runtime: 'tauri',
      repos: true,
      pipeline: true,
    });
    expect(getCapabilities).not.toHaveBeenCalled();
  });
});
