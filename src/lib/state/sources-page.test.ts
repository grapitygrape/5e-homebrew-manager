/**
 * Source Data's own update check, and the one mode setter.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  ReposOverview,
  RepoStatus,
  UpstreamCheckReport,
} from '#lib/api/index.ts';

const api = {
  getReposOverview: vi.fn(),
  fetchAllRepos: vi.fn(),
  checkUpstreamUpdates: vi.fn(),
  setRepoLock: vi.fn(),
  getLastDeployRun: vi.fn(),
  checkAppUpdate: vi.fn(),
};
vi.mock('#lib/api/index.ts', () => api);
vi.mock('#lib/state/runtime.svelte.ts', () => ({
  runtime: {
    whenKnown: (cb: (caps: { repos: boolean }) => void) => cb({ repos: true }),
  },
}));

const { SourcesPage } = await import('./sources-page.svelte.ts');
const { remember } = await import('./page-cache.svelte.ts');

const OVERVIEW = { repos: [] } as unknown as ReposOverview;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const report = (checkedAt: number) =>
  ({ checkedAt, issues: [] }) as unknown as UpstreamCheckReport;

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getReposOverview.mockResolvedValue(OVERVIEW);
  api.fetchAllRepos.mockResolvedValue(OVERVIEW);
  api.checkUpstreamUpdates.mockResolvedValue(report(nowSeconds()));
  api.setRepoLock.mockResolvedValue(OVERVIEW);
  api.getLastDeployRun.mockResolvedValue(null);
});

describe('SourcesPage', () => {
  it('checks by itself when the last check is stale', async () => {
    remember('upstream-check', null);
    new SourcesPage().mount();
    await vi.waitFor(() => expect(api.checkUpstreamUpdates).toHaveBeenCalled());
    expect(api.fetchAllRepos).toHaveBeenCalledTimes(1);
    expect(api.checkUpstreamUpdates).toHaveBeenCalledWith(false);
  });

  it('draws the table before the slow check lands', async () => {
    remember('repos-overview', null);
    remember('upstream-check', null);
    api.fetchAllRepos.mockReturnValue(new Promise(() => {}));
    const page = new SourcesPage();
    page.mount();
    await vi.waitFor(() => expect(api.fetchAllRepos).toHaveBeenCalled());
    await vi.waitFor(() => expect(page.overview).not.toBeNull());
  });

  it('skips the check when the last one is fresh', async () => {
    remember('upstream-check', report(nowSeconds() - 60));
    const page = new SourcesPage();
    page.mount();
    await vi.waitFor(() => expect(api.getReposOverview).toHaveBeenCalled());
    expect(api.fetchAllRepos).not.toHaveBeenCalled();
    expect(api.checkUpstreamUpdates).not.toHaveBeenCalled();
  });

  it('keeps the table when the check fails', async () => {
    api.checkUpstreamUpdates.mockRejectedValue(new Error('offline'));
    const page = new SourcesPage();
    await page.checkNow();
    expect(page.checkError).toBe('offline');
    expect(page.busy).toBeNull();
    expect(page.overview).not.toBeNull();
  });

  it('pins only for the pinned mode', async () => {
    const page = new SourcesPage();
    await page.setMode({ id: '5e-homebrew' } as RepoStatus, 'follow');
    expect(api.setRepoLock).toHaveBeenCalledWith({
      repoId: '5e-homebrew',
      locked: false,
      pinCurrent: false,
      mode: 'follow',
    });
  });
});
