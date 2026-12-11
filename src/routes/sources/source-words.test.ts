import { describe, it, expect } from 'vitest';
import type {
  NextPrepare,
  RepoStatus,
  UpstreamCheckReport,
} from '#lib/api/index.ts';
import {
  currentMode,
  isStale,
  modeChoices,
  nextPrepareLines,
  versionText,
} from './source-words.ts';

const next = (over: Partial<NextPrepare> = {}): NextPrepare => ({
  kind: 'supported',
  targetCommit: null,
  targetVersion: null,
  targetTimestamp: null,
  newerCount: 0,
  atTarget: true,
  ...over,
});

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
  recentTags: [],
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
  nextPrepare: next(),
  ...over,
});

describe('nextPrepareLines', () => {
  it('points a repo with no folder at Settings', () => {
    expect(nextPrepareLines(repo({ path: '' }))).toEqual([
      { text: 'Not set. Choose its folder in Settings.', tone: 'warn' },
    ]);
  });

  it('moves 5e back to its pin, but only warns for other repos', () => {
    const off = next({
      kind: 'pinned',
      atTarget: false,
      targetVersion: '2.12.3',
    });
    expect(nextPrepareLines(repo({ nextPrepare: off }))).toEqual([
      { text: 'moves back to v2.12.3', tone: 'plain' },
    ]);
    expect(
      nextPrepareLines(repo({ id: '5e-homebrew', nextPrepare: off })),
    ).toEqual([
      {
        text: 'moved off its pin by hand; Prepare uses it as it is',
        tone: 'warn',
      },
    ]);
  });

  it('names the version for 5e and counts changes elsewhere on Latest', () => {
    const newer = next({
      kind: 'latest',
      newerCount: 3,
      targetVersion: '2.14.0',
    });
    expect(nextPrepareLines(repo({ nextPrepare: newer }))[0].text).toBe(
      'takes v2.14.0',
    );
    expect(
      nextPrepareLines(repo({ id: '5e-img', nextPrepare: newer }))[0].text,
    ).toBe('takes 3 newer changes');
  });

  it('says whether brew schemas already match the site', () => {
    const follow = (atTarget: boolean) =>
      repo({
        id: '5etools-utils',
        nextPrepare: next({
          kind: 'followSiteVersion',
          targetVersion: '1.9.3',
          atTarget,
        }),
      });
    expect(nextPrepareLines(follow(true))[0].text).toBe(
      'matches the site (v1.9.3)',
    );
    expect(nextPrepareLines(follow(false))[0].text).toBe(
      'switches to v1.9.3 to match the site',
    );
  });

  it('warns that 5e loses hand edits, and no other repo does', () => {
    const dirty = { dirtyFiles: ['a.js', 'b.js'] };
    expect(nextPrepareLines(repo(dirty))).toContainEqual({
      text: 'throws away 2 files edited by hand',
      tone: 'warn',
    });
    expect(
      nextPrepareLines(repo({ ...dirty, id: '5e-homebrew' })),
    ).toHaveLength(1);
  });
});

describe('modes', () => {
  it('shows Follows the site for an auto-locked follower', () => {
    expect(
      currentMode(repo({ nextPrepare: next({ kind: 'followSiteDate' }) })),
    ).toBe('follow');
  });

  it('offers image repos no follow mode', () => {
    expect(modeChoices('homebrew-img').map((c) => c.value)).toEqual([
      'pinned',
      'latest',
    ]);
  });
});

describe('versionText', () => {
  it('writes one leading v', () => {
    expect(versionText('v2.12.3', null)).toBe('v2.12.3');
    expect(versionText(null, null)).toBe('—');
  });
});

describe('isStale', () => {
  const report = { checkedAt: 1000 } as UpstreamCheckReport;
  it('is stale with no report or after 30 minutes', () => {
    expect(isStale(null, 0)).toBe(true);
    expect(isStale(report, 2799)).toBe(false);
    expect(isStale(report, 2801)).toBe(true);
  });
});
