/** Tests for engine/deploy-modules/apply.ts against the fixtures pipeline.rs also checks. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyPatches,
  moduleValues,
  type Patch,
  type Values,
} from '../deploy-modules/apply.ts';

interface Fixture {
  name: string;
  target: string;
  values: Values;
  inserts: Record<string, string>;
  patches: Patch[];
  input: string;
  expected: string;
  status: 'applied' | 'skipped' | 'error';
}

const dir = path.join(import.meta.dirname, '..', 'deploy-modules', 'fixtures');
const fixtures: Fixture[] = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

describe('applyPatches matches the shared fixtures', () => {
  it('has fixtures to check', () => {
    expect(fixtures.length).toBeGreaterThan(10);
  });

  it.each(fixtures.map((f) => [f.name, f] as const))('%s', (_, f) => {
    const out = applyPatches(
      f.input,
      f.target,
      f.patches,
      f.values,
      (n) => f.inserts[n],
    );
    expect(out.text).toBe(f.expected);
    expect(out.status).toBe(f.status);
  });

  it('names the target and note of a required miss', () => {
    const out = applyPatches(
      'abc',
      'js/a.js',
      [{ note: 'Needed', find: 'zzz', replace: 'y' }],
      {},
      () => '',
    );
    expect(out.details).toContain(
      'Required patch failed to match: js/a.js — Needed',
    );
  });
});

describe('moduleValues', () => {
  const def = {
    defaultEnabled: true,
    options: [
      { id: 'on', kind: 'toggle', default: false },
      { id: 'label', kind: 'text', default: 'Ancestries' },
      { id: 'globs', kind: 'list', default: ['a'] },
    ],
  };

  it('uses saved values of the right shape and defaults otherwise', () => {
    const got = moduleValues(def, {
      enabled: false,
      options: { on: true, label: 'Bad "quote"', globs: 'not a list' },
    });
    expect(got).toEqual({
      enabled: false,
      values: { on: true, label: 'Ancestries', globs: ['a'] },
    });
  });

  it('falls back to defaultEnabled with nothing saved', () => {
    expect(moduleValues(def, undefined).enabled).toBe(true);
  });
});

describe('the offline-cache module', () => {
  const def = JSON.parse(
    fs.readFileSync(
      path.join(
        import.meta.dirname,
        '../../../../deploy-modules/offline-cache/module.json',
      ),
      'utf8',
    ),
  );
  // The lines of the site's node/build-sw.mjs that the module edits.
  const buildSw = [
    'const a = await injectManifest({',
    '\tinjectionPoint: "self.__WB_PRECACHE_MANIFEST",',
    '\tglobPatterns: [',
    '\t\t...params.skipHomebrew ? [] : ["homebrew/**/*.json"], // presumably if there is homebrew data it should also be loaded',
    '\t\t"data/*.json",',
    '\t\t"data/**/!(adventure)/*.json", // matches all json in data unless it is a file inside a directory called adventure',
    '\t],',
    '});',
    'const b = await injectManifest({',
    '\tinjectionPoint: "self.__WB_RUNTIME_MANIFEST",',
    '\tglobPatterns: [',
    '\t\t"data/adventure/**/*.json", // matches all adventure json',
    '\t],',
    '});',
  ].join('\n');

  /** Runs the patched file and returns what it asks each list to hold. */
  const build = (options: Values) => {
    const { values } = moduleValues(def, { enabled: true, options });
    const patches: Patch[] = def.entries[0].patches;
    const once = applyPatches(buildSw, 'sw', patches, values, () => '');
    expect(once.status).toBe('applied');
    const twice = applyPatches(once.text, 'sw', patches, values, () => '');
    expect(twice.text).toBe(once.text);
    const lists: { globPatterns: string[]; globIgnores?: string[] }[] = [];
    new Function(
      'injectManifest',
      'params',
      once.text.replaceAll('await ', ''),
    )((o: (typeof lists)[number]) => lists.push(o), {});
    return { upFront: lists[0], onUse: lists[1] };
  };

  it('saves homebrew on first use, minus what the creator leaves out', () => {
    const { upFront, onUse } = build({ extraGlobs: ['homebrew/Big; *.json'] });
    expect(upFront.globPatterns).toEqual([
      'data/*.json',
      'data/**/!(adventure|book)/*.json',
    ]);
    expect(onUse.globPatterns).toContain('data/book/**/*.json');
    expect(onUse.globPatterns).toContain('homebrew/**/*.json');
    expect(onUse.globIgnores).toContain('homebrew/Big; *.json');
    expect(onUse.globIgnores).toContain('homebrew/drafts/**');
    expect(onUse.globIgnores).toContain('homebrew/index.json');
    expect(upFront.globIgnores).toContain('search/index-foundry.json');
  });

  it('asks the network first for the homebrew list, before any saved copy', () => {
    const { values } = moduleValues(def, undefined);
    const out = applyPatches(
      'const revisionCacheFirst = new RevisionCacheFirst();',
      'sw-template.js',
      def.entries[1].patches,
      values,
      () => '',
    );
    expect(out.status).toBe('applied');
    expect(out.text.indexOf('new NetworkFirst')).toBeLessThan(
      out.text.indexOf('new RevisionCacheFirst'),
    );
  });

  it('saves homebrew and books up front when those options are off', () => {
    const { upFront, onUse } = build({
      homebrewOnUse: false,
      booksOnUse: false,
      skipFoundry: false,
    });
    expect(upFront.globPatterns).toContain('homebrew/**/*.json');
    expect(upFront.globPatterns).toContain('data/**/!(adventure)/*.json');
    expect(upFront.globIgnores).not.toContain('search/index-foundry.json');
    expect(onUse.globPatterns).toEqual(['data/adventure/**/*.json']);
  });
});

describe('the faster-local-brew module', () => {
  it('only checksums homebrew kept in the browser', () => {
    const def = JSON.parse(
      fs.readFileSync(
        path.join(
          import.meta.dirname,
          '../../../../deploy-modules/faster-local-brew/module.json',
        ),
        'utf8',
      ),
    );
    const out = applyPatches(
      'head({\n\t\t\tchecksum: CryptUtil.md5(JSON.stringify(json)),\n})',
      'utils-brew-models.js',
      def.entries[0].patches,
      moduleValues(def, undefined).values,
      () => '',
    );
    expect(out.status).toBe('applied');
    const checksum = (isLocal: boolean) =>
      new Function(
        'head',
        'CryptUtil',
        'json',
        'isLocal',
        `return ${out.text}`,
      )(
        (o: { checksum: unknown }) => o.checksum,
        { md5: () => 'hash' },
        {},
        isLocal,
      );
    expect(checksum(true)).toBe(null);
    expect(checksum(false)).toBe('hash');
  });
});
