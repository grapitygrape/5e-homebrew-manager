/** Tests for engine/audit/published-guides.ts and schema-markdown.ts. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  githubOwnerRepo,
  hashGuidesFiles,
  isPublicSiteUrl,
  resolveGuideSources,
  type PublishedGuidesManifest,
} from '../audit/published-guides.ts';
import { buildTypeSchema, typeMetaTable } from '../audit/type-schema.ts';
import {
  renderSchemaIndexMarkdown,
  renderTypeSchemaMarkdown,
} from '../audit/schema-markdown.ts';
import expectedFixture from './fixtures/published-guides/expected.json';

const fixtureDir = resolve(
  import.meta.dirname,
  'fixtures/published-guides',
);

const readFixture = (rel: string): string =>
  readFileSync(resolve(fixtureDir, rel), 'utf8');

describe('hashGuidesFiles', () => {
  // Rust runs the exact same fixture in published_guides.rs::shared_guides_hash_fixture_matches.
  it('matches the shared fixture hash', () => {
    const hash = hashGuidesFiles([
      { path: 'sub/beta.md', content: readFixture('guides/sub/beta.md') },
      { path: 'alpha.md', content: readFixture('guides/alpha.md') },
    ]);
    expect(hash).toBe(expectedFixture.guidesHash);
  });

  it('normalizes CRLF line endings, backslashes, and ignores hidden files', () => {
    const a = hashGuidesFiles([
      { path: 'sub\\note.md', content: 'line 1\r\nline 2\r\n' },
      { path: '.hidden', content: 'ignore' },
      { path: '.git/config', content: 'ignore' },
    ]);
    const b = hashGuidesFiles([
      { path: 'sub/note.md', content: 'line 1\nline 2\n' },
    ]);
    expect(a).toBe(b);
  });
});

describe('schema markdown rendering', () => {
  // Rust runs the exact same fixture in schema_ref.rs::shared_schema_fixture_renders_expected_markdown.
  it('matches the shared schema reference markdown fixture', () => {
    const schemas = {
      'homebrew.json': JSON.parse(readFixture('schema/homebrew.json')),
      'spells/spells.json': JSON.parse(
        readFixture('schema/spells/spells.json'),
      ),
      'util.json': JSON.parse(readFixture('schema/util.json')),
    };
    const spell = buildTypeSchema(schemas, 'spell');
    const mv = buildTypeSchema(schemas, 'magicvariant');
    expect(spell).not.toBeNull();
    expect(mv).not.toBeNull();

    expect(
      renderSchemaIndexMarkdown([spell!, mv!], expectedFixture.schemaVersion),
    ).toBe(expectedFixture.schemaIndexMd);
    expect(
      renderTypeSchemaMarkdown(spell!, expectedFixture.schemaVersion),
    ).toBe(expectedFixture.spellMd);
    expect(
      renderTypeSchemaMarkdown(mv!, expectedFixture.schemaVersion),
    ).toBe(expectedFixture.magicvariantMd);
  });
});

describe('type labels and renderer keys', () => {
  // Rust checks its own table against the same file in
  // schema_ref.rs::guide_meta_matches_the_shared_fixture. After adding a guide,
  // rewrite the file with `npx vitest run -u` on this test, then bring the
  // Rust table level.
  it('match the fixture the Rust mirror is checked against', async () => {
    await expect(
      JSON.stringify(typeMetaTable(), null, 2) + '\n',
    ).toMatchFileSnapshot('./fixtures/published-guides/guide-meta.json');
  });
});

describe('isPublicSiteUrl', () => {
  it('accepts public domains and public IPs', () => {
    expect(isPublicSiteUrl('https://tools.example.com')).toBe(true);
    expect(isPublicSiteUrl('https://my-site.pages.dev/5e/')).toBe(true);
    expect(isPublicSiteUrl('http://1.1.1.1:8080')).toBe(true);
    expect(isPublicSiteUrl('http://172.32.0.1')).toBe(true);
    expect(isPublicSiteUrl('http://100.128.0.1')).toBe(true);
    expect(isPublicSiteUrl('https://[2606:4700:4700::1111]/site')).toBe(true);
  });

  it('rejects localhost, LAN hosts, private IPs, and non-HTTP schemes', () => {
    const nonPublic = [
      '',
      'not-a-url',
      'ftp://example.com',
      'file:///C:/site',
      'http://localhost:8080',
      'http://sub.localhost:8080',
      'http://homelab.local:8080',
      'http://5e.lan',
      'http://site.internal',
      'http://tools.home.arpa',
      'http://nas:8080',
      'http://127.0.0.1:8080',
      'http://0.0.0.0:8080',
      'http://10.0.0.5:8080',
      'http://172.16.0.1',
      'http://172.31.255.254',
      'http://192.168.1.50:8080',
      'http://169.254.1.1',
      'http://100.64.0.1',
      'http://100.127.255.254',
      'http://[::1]:8080',
      'http://[::]:8080',
      'http://[fd12:3456::1]:8080',
      'http://[fe80::1]:8080',
      'http://[::ffff:192.168.1.1]:8080',
    ];
    for (const url of nonPublic) {
      expect(isPublicSiteUrl(url), `expected non-public: ${url}`).toBe(false);
    }
  });
});

describe('githubOwnerRepo', () => {
  it('parses HTTPS and SSH GitHub repo URLs', () => {
    expect(
      githubOwnerRepo('https://github.com/brew-owner/brew-utils.git'),
    ).toBe('brew-owner/brew-utils');
    expect(
      githubOwnerRepo('https://github.com/grapitygrape/5e-homebrew-manager/'),
    ).toBe('grapitygrape/5e-homebrew-manager');
    expect(
      githubOwnerRepo('git@github.com:brew-owner/brew-utils.git'),
    ).toBe('brew-owner/brew-utils');
  });

  it('returns null for non-GitHub URLs', () => {
    expect(githubOwnerRepo('https://gitlab.com/org/repo.git')).toBeNull();
    expect(githubOwnerRepo('')).toBeNull();
  });
});

describe('resolveGuideSources', () => {
  const HASH_BUNDLED = '1111222233334444';
  const HASH_CUSTOM = 'aaaabbbbccccdddd';
  const HASH_OLD = '0000000000000001';

  const currentManifest: PublishedGuidesManifest = {
    appVersion: '0.8.0',
    schemaVersion: '0.17.40',
    schemaFormat: 'markdown',
    guidesHash: HASH_BUNDLED,
    files: ['spell-conversion.md', 'meta.md'],
    schemaTypes: ['spell', 'item'],
  };

  it('uses published site with repo fallback and no warnings when current and bundled', () => {
    const res = resolveGuideSources({
      toolsUrl: 'https://tools.example.com/',
      manifestResult: {
        state: 'ok',
        url: 'https://tools.example.com',
        manifest: currentManifest,
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });

    expect(res.statusLabel).toBe('Guides: live site');
    expect(res.warnings).toEqual([]);
    expect(res.guideSource).toEqual({
      kind: 'published',
      baseUrl: 'https://tools.example.com/hbm-guides',
      fallbackBaseUrl:
        'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides',
      fallbackLabel: 'GitHub v0.8.0',
    });
    expect(res.schemaSource).toEqual({
      kind: 'published-markdown',
      baseUrl: 'https://tools.example.com/hbm-guides/schema',
      types: ['spell', 'item'],
      fallbackBaseUrl:
        'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/v0.17.40/schema/brew',
      fallbackLabel: '5etools-utils v0.17.40',
    });
  });

  it('omits guide repo fallback when published site matches custom local guides', () => {
    const res = resolveGuideSources({
      toolsUrl: 'https://tools.example.com',
      manifestResult: {
        state: 'ok',
        url: 'https://tools.example.com',
        manifest: { ...currentManifest, guidesHash: HASH_CUSTOM },
      },
      localGuidesHash: HASH_CUSTOM,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });

    expect(res.statusLabel).toBe('Guides: live site');
    expect(res.warnings).toEqual([]);
    expect(res.guideSource).toEqual({
      kind: 'published',
      baseUrl: 'https://tools.example.com/hbm-guides',
    });
  });

  it('resolves schemas independently when only schemaVersion is stale', () => {
    const res = resolveGuideSources({
      toolsUrl: 'https://tools.example.com',
      manifestResult: {
        state: 'ok',
        url: 'https://tools.example.com',
        manifest: { ...currentManifest, schemaVersion: '0.17.39' },
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });

    expect(res.statusLabel).toBe('Guides: live site');
    expect(res.guideSource.kind).toBe('published');
    expect(res.schemaSource).toEqual({
      kind: 'github-raw',
      baseUrl:
        'https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/v0.17.40/schema/brew',
      version: '0.17.40',
    });
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('schema reference');
  });

  it('falls back to GitHub when live guides are stale and local guides match bundled', () => {
    const res = resolveGuideSources({
      toolsUrl: 'https://tools.example.com',
      manifestResult: {
        state: 'ok',
        url: 'https://tools.example.com',
        manifest: { ...currentManifest, guidesHash: HASH_OLD },
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });

    expect(res.statusLabel).toBe('Guides: GitHub v0.8.0');
    expect(res.guideSource).toEqual({
      kind: 'github',
      baseUrl:
        'https://raw.githubusercontent.com/grapitygrape/5e-homebrew-manager/v0.8.0/guides',
      version: '0.8.0',
    });
    expect(res.warnings).toEqual([
      'The live copy is older than these guides; publish to update it.',
    ]);
  });

  it('skips GitHub and asks for files when guides are customized and not live', () => {
    const res = resolveGuideSources({
      toolsUrl: 'http://localhost:8080',
      manifestResult: {
        state: 'skipped',
        reason: 'non-public',
        url: 'http://localhost:8080',
      },
      localGuidesHash: HASH_CUSTOM,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });

    expect(res.statusLabel).toBe('Guides: ask for files');
    expect(res.guideSource).toEqual({ kind: 'ask' });
    expect(res.schemaSource.kind).toBe('github-raw');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('local or private');
  });

  it('handles missing manifest (404), unreachable site, and unset URL with clear warnings', () => {
    const missing = resolveGuideSources({
      toolsUrl: 'https://tools.example.com',
      manifestResult: {
        state: 'missing',
        url: 'https://tools.example.com',
        status: 404,
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });
    expect(missing.guideSource.kind).toBe('github');
    expect(missing.warnings[0]).toContain('No published guides');

    const unreachable = resolveGuideSources({
      toolsUrl: 'https://tools.example.com',
      manifestResult: {
        state: 'error',
        url: 'https://tools.example.com',
        message: 'timeout',
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });
    expect(unreachable.guideSource.kind).toBe('github');
    expect(unreachable.warnings[0]).toContain("Couldn't reach");

    const noUrl = resolveGuideSources({
      toolsUrl: '',
      manifestResult: { state: 'skipped', reason: 'no-url' },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });
    expect(noUrl.guideSource.kind).toBe('github');
    expect(noUrl.warnings[0]).toContain('No live site URL');
  });

  it('goes straight to GitHub, without a warning, when the site is local only', () => {
    const res = resolveGuideSources({
      // A public-looking name that only resolves on the home network.
      toolsUrl: 'https://tools.example.com',
      siteLocalOnly: true,
      manifestResult: {
        state: 'ok',
        url: 'https://tools.example.com',
        manifest: currentManifest,
      },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
    });
    expect(res.statusLabel).toBe('Guides: GitHub v0.8.0');
    expect(res.guideSource.kind).toBe('github');
    expect(res.schemaSource.kind).toBe('github-raw');
    expect(res.warnings).toEqual([]);
  });

  it('falls back to ask for schemas when utils repo is not GitHub', () => {
    const res = resolveGuideSources({
      toolsUrl: '',
      manifestResult: { state: 'skipped', reason: 'no-url' },
      localGuidesHash: HASH_BUNDLED,
      bundledGuidesHash: HASH_BUNDLED,
      appVersion: '0.8.0',
      schemaVersion: '0.17.40',
      utilsRepoUrl: 'https://gitlab.example.com/group/5etools-utils.git',
    });
    expect(res.schemaSource).toEqual({ kind: 'ask' });
  });
});
