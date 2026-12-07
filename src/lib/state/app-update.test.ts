/**
 * The update loop: a check at launch and another at each local midnight.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AppUpdateStatus } from '#lib/api/index.ts';

const checkAppUpdate = vi.fn<() => Promise<AppUpdateStatus>>();
vi.mock('#lib/api/index.ts', () => ({ checkAppUpdate }));

const { appUpdate, msUntilMidnight, startAppUpdates } = await import(
  './app-update.svelte.ts'
);

const status = (latest: string): AppUpdateStatus => ({
  current: '0.8.0',
  latest,
  releaseUrl: `https://example.test/v${latest}`,
  supportedTools: null,
  available: true,
  canInstall: true,
  ready: true,
  error: null,
});

describe('msUntilMidnight', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilMidnight(new Date(2026, 10, 29, 23, 30))).toBe(30 * 60_000);
    expect(msUntilMidnight(new Date(2026, 10, 29, 0, 0))).toBe(24 * 3_600_000);
  });
});

describe('startAppUpdates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 22, 0));
    checkAppUpdate.mockReset();
    appUpdate.status = null;
  });
  afterEach(() => vi.useRealTimers());

  it('checks at launch and again at midnight, keeping the last good answer', async () => {
    checkAppUpdate.mockResolvedValueOnce(status('0.9.0'));
    const stop = startAppUpdates();
    await vi.advanceTimersByTimeAsync(0);
    expect(checkAppUpdate).toHaveBeenCalledTimes(1);
    expect(appUpdate.status?.latest).toBe('0.9.0');

    checkAppUpdate.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(2 * 3_600_000 - 1);
    expect(checkAppUpdate).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(checkAppUpdate).toHaveBeenCalledTimes(2);
    expect(appUpdate.status?.latest).toBe('0.9.0');

    checkAppUpdate.mockResolvedValueOnce(status('0.9.1'));
    await vi.advanceTimersByTimeAsync(24 * 3_600_000);
    expect(checkAppUpdate).toHaveBeenCalledTimes(3);
    expect(appUpdate.status?.latest).toBe('0.9.1');

    stop();
    await vi.advanceTimersByTimeAsync(48 * 3_600_000);
    expect(checkAppUpdate).toHaveBeenCalledTimes(3);
  });
});
