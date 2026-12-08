/** Tests for services/release-checks.ts — Deploy Site's Review judgement. */
import { describe, it, expect } from 'vitest';
import {
  judgeRelease,
  canAutoPublish,
  type ReleaseInput,
} from '../release-checks';
import type { LastPrepare, ModuleCheck } from '#lib/api/pipeline.ts';

const skip = (id: string, ...details: string[]): ModuleCheck => ({
  id,
  status: 'skipped',
  details,
});

function input(over: Partial<ReleaseInput> = {}): ReleaseInput {
  const prepare: LastPrepare = {
    at: 200,
    ok: true,
    siteVersion: '2.41.0',
    commits: { '5e': 'b' },
    warnings: [],
    blockedSources: [],
    modules: [
      { id: 'shops', status: 'ok', details: [] },
      { id: 'theme', status: 'off', details: [] },
    ],
  };
  return {
    prepare,
    published: {
      at: 100,
      siteVersion: '2.39.0',
      commits: { '5e': 'a' },
      modules: [],
    },
    moduleTitles: { shops: 'Shops' },
    scriptNames: { from: 'a', to: 'b', missing: [] },
    brews: [{ file: 'A.json', error: null }],
    guides: { failing: [] },
    guideLists: { problems: [] },
    collisions: { errors: 0 },
    schemaSync: null,
    ...over,
  };
}

const byId = (checks: ReturnType<typeof judgeRelease>, id: string) =>
  checks.find((c) => c.id === id)!;

describe('judgeRelease', () => {
  it('passes a clean candidate for an automatic publish', () => {
    const checks = judgeRelease(input());
    expect(
      checks.filter((c) => c.state !== 'ok' && c.state !== 'info'),
    ).toEqual([]);
    expect(canAutoPublish(checks)).toBe(true);
  });

  it('treats a skip the live site already had as normal', () => {
    const checks = judgeRelease(
      input({
        prepare: { ...input().prepare, modules: [skip('shops', 'x missing')] },
        published: {
          ...input().published!,
          modules: [skip('shops', 'x missing')],
        },
      }),
    );
    expect(byId(checks, 'modules').state).toBe('ok');
    expect(canAutoPublish(checks)).toBe(true);
  });

  it('leaves skipped-patch warnings to the customizations line', () => {
    // pipeline.rs warns for every allowMissing patch it skips.
    const checks = judgeRelease(
      input({
        prepare: {
          ...input().prepare,
          warnings: ['Skipped patch (no match): js/x.js — note'],
          modules: [skip('shops', 'x missing')],
        },
        published: {
          ...input().published!,
          modules: [skip('shops', 'x missing')],
        },
      }),
    );
    expect(byId(checks, 'prepare').state).toBe('ok');
    expect(canAutoPublish(checks)).toBe(true);
  });

  it('does not hold back the first publish over skips, with nothing live to compare', () => {
    const checks = judgeRelease(
      input({
        prepare: { ...input().prepare, modules: [skip('shops', 'x missing')] },
        published: null,
      }),
    );
    const modules = byId(checks, 'modules');
    expect(modules.state).toBe('ok');
    expect(modules.details).toEqual(['Shops: x missing']);
    expect(canAutoPublish(checks)).toBe(true);
  });

  it('still fails a customization that errored on the first publish', () => {
    const checks = judgeRelease(
      input({
        prepare: {
          ...input().prepare,
          modules: [{ id: 'shops', status: 'error', details: ['boom'] }],
        },
        published: null,
      }),
    );
    expect(byId(checks, 'modules').state).toBe('fail');
  });

  it('holds back a skip the live site did not have', () => {
    const checks = judgeRelease(
      input({
        prepare: {
          ...input().prepare,
          modules: [skip('shops', 'x missing', 'y missing')],
        },
        published: {
          ...input().published!,
          modules: [skip('shops', 'x missing')],
        },
      }),
    );
    const modules = byId(checks, 'modules');
    expect(modules.state).toBe('warn');
    expect(modules.details).toContain('Shops: y missing');
    expect(canAutoPublish(checks)).toBe(false);
  });

  it('fails a failed Prepare and a brew that does not parse', () => {
    const checks = judgeRelease(
      input({
        prepare: { ...input().prepare, ok: false },
        brews: [{ file: 'Bad.json', error: 'Unexpected token' }],
      }),
    );
    expect(byId(checks, 'prepare').state).toBe('fail');
    expect(byId(checks, 'brews').details).toEqual([
      'Bad.json: Unexpected token',
    ]);
    expect(canAutoPublish(checks)).toBe(false);
  });

  it('leaves guide and collision work off the publish gate', () => {
    const checks = judgeRelease(
      input({
        guides: { failing: ['class-conversion.md'] },
        guideLists: {
          problems: ['adventure-conversion.md: stale "storylines"'],
        },
        collisions: { errors: 2 },
      }),
    );
    expect(byId(checks, 'guides').state).toBe('warn');
    expect(byId(checks, 'guide-lists').state).toBe('warn');
    expect(canAutoPublish(checks)).toBe(true);
  });

  it('holds back when a blocking check could not run', () => {
    const checks = judgeRelease(
      input({ scriptNames: { error: 'git grep failed' } }),
    );
    expect(byId(checks, 'script-names').state).toBe('warn');
    expect(canAutoPublish(checks)).toBe(false);
  });

  it('flags dropped names, and has nothing to compare before a first publish', () => {
    const dropped = judgeRelease(
      input({
        scriptNames: {
          from: 'a',
          to: 'b',
          missing: [{ module: 'shops', names: ['getEntryMediaUrl'] }],
        },
      }),
    );
    expect(byId(dropped, 'script-names').state).toBe('fail');

    const first = judgeRelease(
      input({ scriptNames: { from: null, to: 'b', missing: [] } }),
    );
    expect(byId(first, 'script-names').state).toBe('info');
    expect(canAutoPublish(first)).toBe(true);
  });

  it('blocks auto-publish when 5e is ahead of the supported version, allows supported and behind', () => {
    const supportedSite = {
      tag: 'v2.42.0',
      version: '2.42.0',
      commit: '01b77a4f43acd1de2822250d1046f1a4d83334ec',
      remote: 'https://github.com/5etools-mirror-3/5etools-src.git',
    };
    const ahead = judgeRelease(
      input({ supportedSite, siteCompatibility: 'ahead', siteVersion: '2.43.0' }),
    );
    expect(byId(ahead, 'site-compatibility').state).toBe('warn');
    expect(byId(ahead, 'site-compatibility').blocking).toBe(true);
    expect(canAutoPublish(ahead)).toBe(false);

    const ok = judgeRelease(
      input({ supportedSite, siteCompatibility: 'supported', siteVersion: '2.42.0' }),
    );
    expect(byId(ok, 'site-compatibility').state).toBe('ok');
    expect(canAutoPublish(ok)).toBe(true);

    const behind = judgeRelease(
      input({ supportedSite, siteCompatibility: 'behind', siteVersion: '2.41.0' }),
    );
    expect(byId(behind, 'site-compatibility').state).toBe('info');
    expect(byId(behind, 'site-compatibility').blocking).toBe(false);
    expect(canAutoPublish(behind)).toBe(true);
  });
});
