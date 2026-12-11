/**
 * Server-side render tests for SiteCompatibilityBanner, UpstreamCheckCard,
 * RepoCard, VersionPanel and PrepareTable in `/sources`.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render } from 'svelte/server';
import type {
  NextPrepare,
  ReposOverview,
  RepoStatus,
  SupportedSite,
  UpstreamCheckReport,
} from '#lib/api/index.ts';
import { appUpdate } from '#lib/state/app-update.svelte.ts';
import { deployRun } from '#lib/state/deploy-run.svelte.ts';
import { SourcesPage } from '#lib/state/sources-page.svelte.ts';
import SiteCompatibilityBanner from '#lib/components/SiteCompatibilityBanner.svelte';
import UpstreamCheckCard from './UpstreamCheckCard.svelte';
import RepoCard from './RepoCard.svelte';
import VersionPanel from './VersionPanel.svelte';
import PrepareTable from './PrepareTable.svelte';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';

const SUPPORTED: SupportedSite = {
  tag: 'v2.42.0',
  version: '2.42.0',
  commit: '01b77a4f43acd1de2822250d1046f1a4d83334ec',
  remote: 'https://github.com/5etools-mirror-3/5etools-src.git',
};

const repo = (over: Partial<RepoStatus> = {}): RepoStatus => ({
  id: '5e',
  label: '5etools',
  path: 'C:\\dnd\\5e',
  exists: true,
  branch: 'main',
  commit: 'abc1234',
  fullCommit: 'abc1234567890',
  commitDate: '2026-11-01',
  commitTimestamp: 1730000000,
  commitSubject: 'Release v2.0.0',
  packageVersion: '2.0.0',
  versionTag: { name: 'v2.0.0', timestamp: 1730000000 },
  exactTag: 'v2.0.0',
  nearestTag: 'v2.0.0',
  recentTags: [{ name: 'v2.0.0', timestamp: 1730000000 }],
  behindCount: 0,
  aheadCount: 0,
  dirtyFiles: [],
  atPinnedCommit: true,
  lock: {
    locked: false,
    pinnedCommit: null,
    pinnedRef: null,
    note: '',
    follow5ePackageJson: false,
    follow5eDate: false,
  },
  nextPrepare: {
    kind: 'supported',
    targetCommit: null,
    targetVersion: null,
    targetTimestamp: null,
    newerCount: 0,
    atTarget: true,
  },
  ...over,
});

const stripComments = (html: string) =>
  html.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');

describe('SiteCompatibilityBanner', () => {
  it('stays hidden when 5e matches the supported version', () => {
    const body = stripComments(
      render(SiteCompatibilityBanner, {
        props: {
          supportedSite: SUPPORTED,
          compatibility: 'supported',
          currentVersion: '2.42.0',
          onSwitch: () => {},
        },
      }).body,
    ).trim();
    expect(body).toBe('');
  });

  it('warns and offers one-click switch when 5e is ahead of supported', () => {
    const body = stripComments(
      render(SiteCompatibilityBanner, {
        props: {
          supportedSite: SUPPORTED,
          compatibility: 'ahead',
          currentVersion: '2.43.0',
          onSwitch: () => {},
        },
      }).body,
    );
    expect(body).toContain(
      '5etools v2.43.0 is newer than the version this app supports (v2.42.0)',
    );
    expect(hasAction(body, 'switch-supported')).toBe(true);
  });

  it('offers update when behind unless showBehind is false', () => {
    const shown = stripComments(
      render(SiteCompatibilityBanner, {
        props: {
          supportedSite: SUPPORTED,
          compatibility: 'behind',
          currentVersion: '2.41.0',
          showBehind: true,
          onSwitch: () => {},
        },
      }).body,
    );
    expect(hasAction(shown, 'switch-supported')).toBe(true);

    const hidden = stripComments(
      render(SiteCompatibilityBanner, {
        props: {
          supportedSite: SUPPORTED,
          compatibility: 'behind',
          currentVersion: '2.41.0',
          showBehind: false,
          onSwitch: () => {},
        },
      }).body,
    ).trim();
    expect(hidden).toBe('');
  });
});

describe('UpstreamCheckCard', () => {
  const baseReport = (
    over: Partial<UpstreamCheckReport> = {},
  ): UpstreamCheckReport => ({
    checkedAt: 1730000000,
    fetched: true,
    upToDate: true,
    ready: true,
    site: {
      id: '5e',
      label: '5etools',
      currentVersion: '2.42.0',
      targetVersion: '2.42.0',
      targetRef: 'origin/main',
      targetDescribe: 'v2.42.0',
      behindCommits: 0,
    },
    utils: {
      id: '5etools-utils',
      label: '5etools-utils',
      currentVersion: '0.17.39',
      targetVersion: '0.17.39',
      targetRef: 'v0.17.39',
      targetDescribe: 'v0.17.39',
      behindCommits: 0,
    },
    wantedUtils: '0.17.39',
    patchesChecked: 42,
    diffsChecked: 1,
    issues: [],
    warnings: [],
    supportedSite: SUPPORTED,
    siteCompatibility: 'supported',
    upstreamCompatibility: 'supported',
    ...over,
  });

  it('shows ready summary and supported version when up to date', () => {
    const body = stripComments(
      render(UpstreamCheckCard, {
        props: {
          report: baseReport(),
          busy: false,
          onRecheck: () => {},
        },
      }).body,
    );
    expect(body).toContain('Upstream readiness');
    expect(body).toContain('Up to date and all active modules apply cleanly');
    expect(body).toContain('(app supports v2.42.0)');
    expect(body).toContain('42 patches, 1 diff');
  });

  it('notes when upstream is ahead of supported, shows supported tools version, and offers restart when staged', () => {
    const body = stripComments(
      render(UpstreamCheckCard, {
        props: {
          report: baseReport({
            upToDate: false,
            ready: false,
            upstreamCompatibility: 'ahead',
            site: {
              id: '5e',
              label: '5etools',
              currentVersion: '2.42.0',
              targetVersion: '2.43.0',
              targetRef: 'origin/main',
              targetDescribe: 'v2.43.0',
              behindCommits: 3,
            },
            issues: [
              {
                category: 'patch',
                module: 'trim-navigation',
                moduleTitle: 'Trim navigation',
                enabled: true,
                message: 'js/navigation.js anchor missing',
              },
              {
                category: 'copy',
                module: 'home-page',
                moduleTitle: 'Home page',
                enabled: false,
                message: 'index.html changed upstream',
              },
            ],
          }),
          appUpdate: {
            current: '0.8.0',
            latest: '0.9.0',
            releaseUrl:
              'https://github.com/grapitygrape/5e-homebrew-manager/releases/tag/v0.9.0',
            supportedTools: 'v2.43.0',
            available: true,
            canInstall: true,
            ready: true,
            error: null,
          },
          busy: false,
          onRecheck: () => {},
          onRestartUpdate: () => {},
        },
      }).body,
    );
    expect(body).toContain('1 issue needs attention');
    expect(body).toContain('v2.42.0 → v2.43.0 (3 commits behind origin/main)');
    expect(body).toContain(
      'Upstream 5etools v2.43.0 is newer than this app supports (v2.42.0)',
    );
    expect(body).toContain(
      'Homebrew Manager v0.9.0 is available (supports 5etools v2.43.0)',
    );
    expect(hasAction(body, 'restart-update')).toBe(true);
    expect(body).toContain('trim-navigation');
    expect(body).toContain('1 additional notice on disabled or replaced');
  });
});

const pinnedOff = (id: string) =>
  repo({
    id,
    atPinnedCommit: false,
    commit: 'def5678',
    lock: {
      locked: true,
      mode: id === '5e' ? 'pinned' : null,
      pinnedCommit: 'abc1234',
      pinnedRef: 'v2.0.0',
      note: '',
      follow5ePackageJson: false,
      follow5eDate: false,
    },
  });

const cardBody = (r: RepoStatus, page = new SourcesPage()) => {
  page.tagChoice[r.id] = '';
  page.customRef[r.id] = '';
  return stripComments(render(RepoCard, { props: { repo: r, page } }).body);
};

describe('RepoCard', () => {
  it('offers the rollback for a repo off its pin, and no mode controls', () => {
    const body = cardBody(pinnedOff('5e'));
    expect(hasAction(body, 'roll-back')).toBe(true);
    expect(body).not.toContain('type="checkbox"');
    expect(body).toContain('Switch now and pin');
  });

  it("offers 5e's date for partnered brews newer than the site", () => {
    const page = new SourcesPage();
    page.overview = overview([repo({ id: '5e-homebrew' })], {
      homebrewCommitsAfter5e: 4,
    });
    expect(
      hasAction(cardBody(repo({ id: '5e-homebrew' }), page), 'sync-homebrew'),
    ).toBe(true);
  });
});

const plan = (over: Partial<NextPrepare>): NextPrepare => ({
  kind: 'supported',
  targetCommit: null,
  targetVersion: null,
  targetTimestamp: null,
  newerCount: 0,
  atTarget: true,
  ...over,
});

function overview(
  repos: RepoStatus[],
  schema: Partial<ReposOverview['schemaSync']> = {},
  over: Partial<ReposOverview> = {},
): ReposOverview {
  return {
    webRoot: 'C:\\dnd',
    siteDeployFolders: [],
    configPath: 'C:\\dnd\\hbm-config.json',
    repos,
    schemaSync: {
      siteVersion: '2.0.0',
      expectedUtilsVersion: '2.0.0',
      actualUtilsVersion: '2.0.0',
      status: 'synced',
      message: '',
      homebrewCommitsAfter5e: 0,
      ...schema,
    },
    supportedSite: SUPPORTED,
    siteCompatibility: 'supported',
    ...over,
  };
}

describe('VersionPanel', () => {
  afterEach(() => {
    appUpdate.status = null;
    deployRun.busy = null;
  });

  const readyUpdate = () => {
    appUpdate.status = {
      current: '0.12.0',
      latest: '0.13.0',
      releaseUrl: null,
      supportedTools: null,
      available: true,
      canInstall: true,
      ready: true,
      error: null,
    };
  };

  const panelBody = (page: SourcesPage) =>
    stripComments(render(VersionPanel, { props: { page } }).body);

  it('offers the restart, but not while a run is going', () => {
    readyUpdate();
    const page = new SourcesPage();
    page.overview = overview([repo({ packageVersion: '2.42.0' })]);
    expect(isDisabled(actionTag(panelBody(page), 'restart-update'))).toBe(
      false,
    );
    deployRun.busy = 'Prepare';
    expect(isDisabled(actionTag(panelBody(page), 'restart-update'))).toBe(true);
  });

  it('warns on Latest past supported and lists what no longer fits', () => {
    const page = new SourcesPage();
    const site = repo({
      packageVersion: '2.43.0',
      lock: { ...repo().lock, mode: 'latest' },
      nextPrepare: plan({ kind: 'latest' }),
    });
    page.overview = overview([site], {}, { siteCompatibility: 'ahead' });
    page.upstream = {
      checkedAt: 1730000000,
      site: { targetVersion: '2.43.0' },
      upstreamCompatibility: 'ahead',
      patchesChecked: 40,
      diffsChecked: 2,
      issues: [
        {
          category: 'patch',
          module: 'trim-nav',
          moduleTitle: 'Trim navigation',
          enabled: true,
          message: 'anchor missing',
        },
      ],
      warnings: [],
    } as unknown as UpstreamCheckReport;
    const body = panelBody(page);
    expect(hasAction(body, 'switch-supported')).toBe(true);
    expect(body).toContain('42 customizations still fit');
    expect(body).toContain('Trim navigation: anchor missing');
  });
});

describe('PrepareTable', () => {
  const tableBody = (repos: RepoStatus[], schema = {}) => {
    const page = new SourcesPage();
    page.overview = overview(repos, schema);
    return stripComments(render(PrepareTable, { props: { page } }).body);
  };

  it('shows image repos loading from GitHub without a mode select', () => {
    const body = tableBody([
      repo({
        id: 'homebrew-img',
        nextPrepare: plan({ kind: 'notDownloaded' }),
      }),
    ]);
    expect(body).toContain('Loads from GitHub');
    expect(hasAction(body, 'mode-homebrew-img')).toBe(false);
  });

  it('sends a repo with no folder to Settings', () => {
    const body = tableBody([repo({ id: '5e-img', path: '', exists: false })]);
    expect(body).toContain('Not set. Choose its folder in Settings.');
    expect(hasAction(body, 'mode-5e-img')).toBe(false);
  });

  it('offers to match brew schemas to the site when not following', () => {
    const utils = repo({
      id: '5etools-utils',
      nextPrepare: plan({ kind: 'latest' }),
    });
    const body = tableBody([utils], {
      status: 'behind',
      expectedUtilsVersion: '2.1.0',
    });
    expect(body).toContain("Doesn't match the site (5e wants v2.1.0).");
    expect(hasAction(body, 'sync-utils')).toBe(true);
  });
});
