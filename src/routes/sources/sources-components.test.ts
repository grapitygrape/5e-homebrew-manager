/**
 * Server-side render tests for SiteCompatibilityBanner, SchemaSyncBanner,
 * UpstreamCheckCard, and RepoCard in `/sources`.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type {
  RepoStatus,
  SchemaSyncReport,
  SupportedSite,
  UpstreamCheckReport,
} from '#lib/api/index.ts';
import { SourcesPage } from '#lib/state/sources-page.svelte.ts';
import SiteCompatibilityBanner from '#lib/components/SiteCompatibilityBanner.svelte';
import SchemaSyncBanner from './SchemaSyncBanner.svelte';
import UpstreamCheckCard from './UpstreamCheckCard.svelte';
import RepoCard from './RepoCard.svelte';
import { hasAction } from '#lib/__tests__/actions.ts';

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

describe('SchemaSyncBanner', () => {
  it('shows clean status without fix buttons when synced', () => {
    const schema: SchemaSyncReport = {
      status: 'synced',
      siteVersion: '2.0.0',
      expectedUtilsVersion: '2.0.0',
      actualUtilsVersion: '2.0.0',
      message: 'Synced',
      homebrewCommitsAfter5e: 0,
    };
    const body = stripComments(
      render(SchemaSyncBanner, {
        props: {
          schema,
          site: repo(),
          homebrewAnchored: false,
          busy: false,
          onSyncUtils: () => {},
          onSyncHomebrew: () => {},
        },
      }).body,
    );

    expect(body).toContain('Version check');
    expect(body).toContain('5etools-utils v2.0.0');
    expect(hasAction(body, 'sync-utils')).toBe(false);
    expect(hasAction(body, 'sync-homebrew')).toBe(false);
  });

  it('offers fix buttons when schemas drift or homebrew is newer than 5e', () => {
    const schema: SchemaSyncReport = {
      status: 'behind',
      siteVersion: '2.0.0',
      expectedUtilsVersion: '2.0.0',
      actualUtilsVersion: '1.9.0',
      message: 'Schemas are behind 5e.',
      homebrewCommitsAfter5e: 4,
    };
    const body = stripComments(
      render(SchemaSyncBanner, {
        props: {
          schema,
          site: repo(),
          homebrewAnchored: true,
          busy: false,
          onSyncUtils: () => {},
          onSyncHomebrew: () => {},
        },
      }).body,
    );

    expect(body).toContain('Schemas are behind 5e.');
    expect(hasAction(body, 'sync-utils')).toBe(true);
    expect(body).toContain('4 commits newer');
    expect(hasAction(body, 'sync-homebrew')).toBe(true);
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
          onDismiss: () => {},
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
          onDismiss: () => {},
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

describe('RepoCard', () => {
  it('renders drift banner, rollback button, and update mode picker for 5e', () => {
    const page = new SourcesPage();
    const drifted = repo({
      atPinnedCommit: false,
      commit: 'def5678',
      dirtyFiles: ['js/parser.js'],
      lock: {
        locked: true,
        mode: 'pinned',
        pinnedCommit: 'abc1234',
        pinnedRef: 'v2.0.0',
        note: 'Pinned for release',
        follow5ePackageJson: false,
        follow5eDate: false,
      },
    });
    page.tagChoice[drifted.id] = '';
    page.customRef[drifted.id] = '';

    const body = stripComments(
      render(RepoCard, { props: { repo: drifted, page } }).body,
    );
    expect(body).toContain('Locked at abc1234');
    expect(body).toContain(
      'Moved off its locked commit abc1234 (now at def5678)',
    );
    expect(hasAction(body, 'roll-back')).toBe(true);
    expect(body).toContain('1 changed');
    expect(body).toContain('Update mode');
    expect(body).toContain('Latest upstream (advanced)');
  });

  it('renders repo-specific Prepare toggles and missing-folder prompt', () => {
    const page = new SourcesPage();
    const utils = repo({ id: '5etools-utils', label: '5etools-utils' });
    page.tagChoice[utils.id] = '';
    page.customRef[utils.id] = '';
    const utilsBody = stripComments(
      render(RepoCard, { props: { repo: utils, page } }).body,
    );
    expect(utilsBody).toContain('Auto-match 5e/package.json on Prepare');

    const missing = repo({
      id: '5e-img',
      label: '5e images',
      path: '',
      exists: false,
    });
    const missingBody = stripComments(
      render(RepoCard, { props: { repo: missing, page } }).body,
    );
    expect(missingBody).toContain('Not set. Choose its folder in');
  });
});
