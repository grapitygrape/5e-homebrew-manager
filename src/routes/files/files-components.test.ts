/**
 * The Files view's row and index notice, rendered server-side. Pins what a
 * collapsed and an expanded row draw, and which index.json actions are offered.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { HomebrewFiles } from '#lib/api/index.ts';
import { FilesPage } from '#lib/state/files-page.svelte.ts';
import HomebrewFileRow from './HomebrewFileRow.svelte';
import IndexMismatchBanner from './IndexMismatchBanner.svelte';
import { actionTags, hasAction } from '#lib/__tests__/actions.ts';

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
  opts: { open?: boolean; canDeploy?: boolean; f?: FileRow; showUnreleased?: boolean } = {},
) {
  const page = new FilesPage();
  const f = opts.f ?? file();
  if (opts.open) page.toggleRow(f.file);
  // Svelte's hydration comments sit between a button and its label.
  return render(HomebrewFileRow, {
    props: { f, canDeploy: opts.canDeploy ?? false, page, showUnreleased: opts.showUnreleased },
  }).body.replace(/<!--[\s\S]*?-->/g, '');
}

describe('HomebrewFileRow', () => {
  it('draws the name and byline collapsed, with the actions in its menu', () => {
    const body = row();
    expect(body).toContain('My Brew');
    expect(body).toContain('Me; Brew.json');
    const menu = body.slice(body.indexOf('role="menu"'));
    expect(hasAction(menu, 'scan')).toBe(true);
    expect(body).not.toMatch(/spell/);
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

  it('draws the counts once expanded', () => {
    expect(row({ open: true })).toMatch(/spell/);
  });

  it('reports invalid JSON instead of counts', () => {
    const body = row({ open: true, f: file({ error: 'Unexpected token' }) });
    expect(body).toContain('Invalid JSON — Unexpected token');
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
