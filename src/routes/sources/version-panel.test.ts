import { describe, it, expect } from 'vitest';
import type { AppUpdateStatus, UpstreamCheckReport } from '#lib/api/index.ts';
import { versionPanel, type VersionPanelInput } from './version-panel.ts';

const SUPPORTED = {
  tag: 'v2.12.3',
  version: '2.12.3',
  commit: '01b77a4f43acd1de2822250d1046f1a4d83334ec',
  remote: 'https://github.com/5etools-mirror-3/5etools-src.git',
};

const upstream = (
  targetVersion: string,
  upstreamCompatibility: UpstreamCheckReport['upstreamCompatibility'],
) =>
  ({
    checkedAt: 1730000000,
    site: { targetVersion },
    upstreamCompatibility,
  }) as UpstreamCheckReport;

const update = (over: Partial<AppUpdateStatus> = {}): AppUpdateStatus => ({
  current: '0.12.0',
  latest: '0.13.0',
  releaseUrl: 'https://example.test/releases/latest',
  supportedTools: 'v2.14.0',
  available: true,
  canInstall: true,
  ready: false,
  error: null,
  ...over,
});

const input = (over: Partial<VersionPanelInput> = {}): VersionPanelInput => ({
  mode: 'supported',
  liveVersion: '2.12.3',
  checkoutVersion: '2.12.3',
  targetVersion: '2.12.3',
  supported: SUPPORTED,
  compatibility: 'supported',
  upstream: null,
  appUpdate: null,
  checkError: null,
  ...over,
});

describe('versionPanel', () => {
  it('shows only the version with no supported manifest', () => {
    const state = versionPanel(input({ supported: null }));
    expect(state).toMatchObject({
      tone: 'ok',
      headline: 'Your site is on 5etools v2.12.3.',
      actions: [],
      showFit: false,
    });
  });

  it('is quiet on the supported version', () => {
    expect(versionPanel(input())).toEqual({
      tone: 'ok',
      headline:
        'Your site is on 5etools v2.12.3, the version this app supports.',
      lines: [],
      actions: [],
      showFit: false,
    });
  });

  it('points at the app update when a newer 5etools is out', () => {
    const state = versionPanel(
      input({ upstream: upstream('2.14.0', 'ahead'), appUpdate: update() }),
    );
    expect(state.tone).toBe('info');
    expect(state.lines).toEqual([
      '5etools v2.14.0 is out. Homebrew Manager v0.13.0 supports 5etools v2.14.0.',
    ]);
    expect(state.actions).toEqual(['release-page']);
  });

  it('says no app supports a newer 5etools yet', () => {
    expect(
      versionPanel(input({ upstream: upstream('2.14.0', 'ahead') })).lines,
    ).toEqual([
      "5etools v2.14.0 is out. This app doesn't support it yet; the next Homebrew Manager update will.",
    ]);
  });

  it.each([
    [{ ready: true }, 'restart-update'],
    [{ canInstall: true }, 'release-page'],
    [{ canInstall: false }, 'pull-image'],
  ] as const)('offers the app update that fits %o', (over, action) => {
    expect(versionPanel(input({ appUpdate: update(over) })).actions).toEqual([
      action,
    ]);
  });

  it('sends a site behind supported to Deploy', () => {
    const state = versionPanel(
      input({
        liveVersion: '2.11.0',
        checkoutVersion: '2.11.0',
        compatibility: 'behind',
      }),
    );
    expect(state.headline).toBe(
      'This app supports v2.12.3. The next Prepare updates your site to it.',
    );
    expect(state.actions).toEqual(['deploy']);
  });

  it('warns about a pin newer than supported', () => {
    const state = versionPanel(
      input({
        mode: 'pinned',
        targetVersion: '2.14.0',
        compatibility: 'ahead',
      }),
    );
    expect(state).toMatchObject({
      tone: 'warn',
      headline: 'Your site is pinned to v2.14.0. This app supports v2.12.3.',
      actions: ['track-supported'],
    });
  });

  it('warns on Latest past supported, from the upstream report', () => {
    const state = versionPanel(
      input({ mode: 'latest', upstream: upstream('2.14.0', 'ahead') }),
    );
    expect(state).toMatchObject({
      tone: 'warn',
      headline:
        'Your site takes the newest 5etools (v2.14.0), newer than this app supports (v2.12.3). Customizations may break.',
      actions: ['switch-supported'],
      showFit: true,
    });
  });

  it('is calm on Latest within supported', () => {
    const state = versionPanel(
      input({ mode: 'latest', upstream: upstream('2.12.3', 'supported') }),
    );
    expect(state.tone).toBe('ok');
    expect(state.headline).toBe(
      'Your site takes the newest 5etools: v2.12.3, which this app supports.',
    );
  });

  it('says a prepared version is waiting, only once something is published', () => {
    const prepared = input({
      liveVersion: '2.12.3',
      checkoutVersion: '2.13.0',
    });
    expect(versionPanel(prepared).lines).toContain(
      'v2.13.0 is prepared and waiting to be published on Deploy.',
    );
    const fresh = versionPanel(
      input({ liveVersion: null, checkoutVersion: '2.13.0' }),
    );
    expect(fresh.headline).toBe('Your site is on 5etools v2.13.0.');
    expect(fresh.lines).toEqual([]);
  });

  it('reports a failed check', () => {
    expect(versionPanel(input({ checkError: 'offline' })).lines).toEqual([
      "Couldn't check for updates: offline.",
    ]);
  });
});
