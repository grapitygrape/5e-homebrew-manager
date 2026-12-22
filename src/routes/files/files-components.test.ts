/**
 * The Files view's row and index notice, rendered server-side. Pins what a
 * collapsed and an expanded row draw, and which index.json actions are offered.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { BrewStatus, HomebrewFiles } from '#lib/api/index.ts';
import { FilesPage } from '#lib/state/files-page.svelte.ts';
import HomebrewFileRow from './HomebrewFileRow.svelte';
import IndexMismatchBanner from './IndexMismatchBanner.svelte';
import { actionTag, actionTags, hasAction } from '#lib/__tests__/actions.ts';

type FileRow = HomebrewFiles['homebrew']['files'][number];

const file = (over: Partial<FileRow> = {}): FileRow =>
  ({
    file: 'Me; Brew.json',
    name: 'My Brew',
    authors: 'Me',
    size: 2048,
    mtime: 0,
    counts: { spell: 3 },
    sources: [{ json: 'MeBrew' }],
    error: undefined,
    ...over,
  }) as FileRow;

function row(
  opts: { open?: boolean; canDeploy?: boolean; f?: FileRow; showUnreleased?: boolean; status?: BrewStatus } = {},
) {
  const page = new FilesPage();
  const f = opts.f ?? file();
  if (opts.open) page.toggleRow(f.file);
  if (opts.status) page.repoStatus = { [f.file]: opts.status };
  // Svelte's hydration comments sit between a button and its label.
  return render(HomebrewFileRow, {
    props: { f, canDeploy: opts.canDeploy ?? false, page, showUnreleased: opts.showUnreleased },
  }).body.replace(/<!--[\s\S]*?-->/g, '');
}

describe('HomebrewFileRow', () => {
  it('draws the name, byline and contents collapsed, with the actions in its menu', () => {
    const body = row();
    expect(body).toContain('My Brew');
    expect(body).toContain('Me; Brew.json');
    const menu = body.slice(body.indexOf('role="menu"'));
    expect(hasAction(menu, 'scan')).toBe(true);
    expect(body).toContain('3 spells');
    expect(hasAction(body, 'deploy')).toBe(false);
    expect(hasAction(row({ canDeploy: true }), 'deploy')).toBe(true);
  });

  it('offers the Foundry export and intake only in a dev build', () => {
    const release = row({ showUnreleased: false });
    expect(hasAction(release, 'check-foundry')).toBe(true);
    expect(hasAction(release, 'export-foundry')).toBe(false);
    expect(hasAction(release, 'prepare-foundry')).toBe(false);
    const dev = row({ showUnreleased: true });
    expect(hasAction(dev, 'export-foundry')).toBe(true);
    expect(hasAction(dev, 'prepare-foundry')).toBe(true);
  });

  it('opens the file in the Builder from its name', () => {
    expect(actionTag(row(), 'open-file')).toContain(
      'href="/parser?file=Me%3B%20Brew.json"',
    );
  });

  it('keeps supporting data for the details', () => {
    const f = file({ counts: { spell: 3, spellFluff: 2 } });
    expect(row({ f })).not.toContain('spell lore');
    expect(row({ f, open: true })).toContain('spell lore');
  });

  it('reports invalid JSON instead of contents, without expanding', () => {
    const body = row({ f: file({ error: 'Unexpected token' }) });
    expect(body).toContain('Invalid JSON: Unexpected token');
    expect(body).not.toContain('3 spells');
  });

  it('badges a file that differs from the homebrew repo, and not one that matches', () => {
    const repoFile = 'spell/Me; Brew.json';
    expect(row({ status: { state: 'edited', repoFile } })).toContain('Edited');
    expect(row({ status: { state: 'local', repoFile: null } })).toContain('Local only');
    expect(row({ status: { state: 'same', repoFile } })).not.toContain('file-badge');
  });

  it("gives the repo's filename when it isn't this one", () => {
    const status = { state: 'outdated', repoFile: 'spell/Me; Brew 2.json' } as const;
    expect(row({ open: true, status })).toContain('spell/Me; Brew 2.json');
  });
});

describe('IndexMismatchBanner', () => {
  it('offers keep/move for unlisted files and restore only from unused/', () => {
    const body = render(IndexMismatchBanner, {
      props: {
        index: {
          path: 'homebrew',
          unlisted: ['Stray; File.json'],
          missing: [
            { file: 'Gone; Back.json', inUnused: true },
            { file: 'Gone; Lost.json', inUnused: false },
          ],
        },
      },
    }).body;
    expect(body).toContain('Stray; File.json');
    expect(hasAction(body, 'keep-all')).toBe(true);
    expect(hasAction(body, 'restore-all')).toBe(true);
    // Only the file still in unused/ can be restored.
    expect(actionTags(body, 'restore')).toHaveLength(1);
    expect(body).toContain('Not in unused/ either');
  });

  it('draws nothing when the folder and index.json agree', () => {
    const body = render(IndexMismatchBanner, {
      props: { index: { path: 'homebrew', unlisted: [], missing: [] } },
    }).body;
    expect(body).not.toContain('index-list');
  });
});
