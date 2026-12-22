/**
 * The Files view's row and index notice, rendered server-side. Pins what a
 * collapsed and an expanded row draw, and which index.json actions are offered.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { BrewStatus, HomebrewFiles } from '#lib/api/index.ts';
import { FilesPage, type RepoUpdate } from '#lib/state/files-page.svelte.ts';
import HomebrewFileRow from './HomebrewFileRow.svelte';
import IndexMismatchBanner from './IndexMismatchBanner.svelte';
import UpdateReviewModal from './UpdateReviewModal.svelte';
import { planUpdate } from '#lib/engine/brew-update.ts';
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
  opts: { open?: boolean; canDeploy?: boolean; f?: FileRow; showUnreleased?: boolean; status?: BrewStatus; update?: RepoUpdate } = {},
) {
  const page = new FilesPage();
  const f = opts.f ?? file();
  if (opts.open) page.toggleRow(f.file);
  if (opts.status) page.repoStatus = { [f.file]: opts.status };
  if (opts.update) page.updates = { [f.file]: opts.update };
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

  it('offers Update only when the repo has something for the file', () => {
    const edited = { state: 'edited', repoFile: 'spell/Me; Brew.json' } as const;
    const update: RepoUpdate = { outcome: 'waiting', plan: plan('theirs'), mine: '', theirs: '' };
    const body = row({ status: edited, update });
    expect(hasAction(body, 'update-from-repo')).toBe(true);
    expect(body).toContain('Edited · 2 updates');
    for (const outcome of ['upToDate', 'tooDifferent'] as const)
      expect(hasAction(row({ status: edited, update: { outcome } }), 'update-from-repo')).toBe(false);
    expect(hasAction(row({ status: { ...edited, state: 'outdated' } }), 'update-from-repo')).toBe(true);
  });
});

it("leaves out the date hint once the repo's copy has been compared", () => {
  const draw = (status?: BrewStatus) => {
    const page = new FilesPage();
    if (status) page.repoStatus = { 'Me; Brew.json': status };
    const upstream = { folder: 'spell', updated: 1794153308, local: 1791468262 };
    return render(HomebrewFileRow, { props: { f: file(), canDeploy: false, page, upstream } }).body;
  };
  expect(draw()).toContain('Repo updated');
  expect(draw({ state: 'same', repoFile: 'spell/Me; Brew.json' })).not.toContain('Repo updated');
});

/** The repo changed A and added B; `mine` is what this copy did to A. */
function plan(mine: 'theirs' | 'clash') {
  const feat = (name: string, level: number) => ({ name, source: 'X', level });
  return planUpdate(
    { feat: [feat('A', 1)] },
    { feat: [feat('A', mine === 'clash' ? 3 : 1)] },
    { feat: [feat('A', 2), feat('B', 1)] },
  );
}

describe('UpdateReviewModal', () => {
  const review = (mine: 'theirs' | 'clash') =>
    render(UpdateReviewModal, {
      props: { name: 'My Brew', plan: plan(mine), onapply: async () => {}, onclose: () => {} },
    }).body;

  it('waits for a clash to be settled, with nothing chosen', () => {
    const body = review('clash');
    expect(actionTag(body, 'apply-update')).toContain('disabled');
    for (const choice of ['clash-mine', 'clash-theirs', 'clash-edited'])
      expect(actionTag(body, choice)).not.toContain('checked');
  });

  it('can go ahead when nothing clashes', () => {
    expect(actionTag(review('theirs'), 'apply-update')).not.toContain('disabled');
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
