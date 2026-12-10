/**
 * Server-side render tests for the Setup step components and portable import
 * banner, plus pure helper checks from `setup-page.svelte.ts`.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { FolderCheck, SetupDraft } from '#lib/api/index.ts';
import {
  SetupPage,
  canSyncFolder,
  folderNote,
  gitProgressParts,
  zipUrl,
} from '#lib/state/setup-page.svelte.ts';
import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
import SetupImportBanner from './SetupImportBanner.svelte';
import SetupStart from './SetupStart.svelte';
import SetupReposStep from './SetupReposStep.svelte';
import SetupFoldersStep from './SetupFoldersStep.svelte';
import SetupDownloadStep from './SetupDownloadStep.svelte';
import SetupDeployStep from './SetupDeployStep.svelte';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';

const check = (
  state: FolderCheck['state'],
  over: Partial<FolderCheck> = {},
): FolderCheck => ({
  state,
  commitDate: null,
  remote: null,
  shallow: false,
  ...over,
});

const makeDraft = (): SetupDraft => ({
  parent: 'C:\\dnd',
  repos: {
    tools: {
      url: 'https://github.com/5etools-mirror-3/5etools-src',
      path: 'C:\\dnd\\5e',
    },
    siteImages: { url: '', path: '' },
    homebrew: {
      url: 'https://github.com/TheGiddyLimit/homebrew',
      path: 'C:\\dnd\\5e-homebrew',
    },
    images: { url: '', path: '' },
    utils: {
      url: 'https://github.com/TheGiddyLimit/5etools-utils',
      path: 'C:\\dnd\\5etools-utils',
    },
  },
  siteDeployFolders: ['C:\\www\\5e'],
  homebrewDeployFolders: ['C:\\foundry\\Data\\homebrew'],
});

const stripComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

describe('Setup step helpers', () => {
  it('formats GitHub ZIP archive URLs cleanly', () => {
    expect(zipUrl('https://github.com/org/repo.git')).toBe(
      'https://github.com/org/repo/archive/HEAD.zip',
    );
    expect(zipUrl(' https://github.com/org/repo/// ')).toBe(
      'https://github.com/org/repo/archive/HEAD.zip',
    );
  });

  it('classifies folder check states and sync eligibility', () => {
    expect(
      folderNote(check('match', { commitDate: '2026-11-01' })).variant,
    ).toBe('positive');
    expect(folderNote(check('noGit')).variant).toBe('warning');
    expect(canSyncFolder(undefined)).toBe(true);
    expect(canSyncFolder(check('empty'))).toBe(true);
    expect(canSyncFolder(check('otherRepo', { remote: 'x' }))).toBe(false);
  });

  it('splits a git progress line into phase and transfer', () => {
    expect(
      gitProgressParts(
        'Receiving objects:  38% (123456/456789), 1.20 GiB | 3.00 MiB/s',
      ),
    ).toEqual({
      phase: 'Receiving objects 38%',
      transfer: '1.20 GiB · 3.00 MiB/s',
    });
    expect(gitProgressParts('Resolving deltas: 100% (5/5), done.')).toEqual({
      phase: 'Resolving deltas 100%',
      transfer: null,
    });
    expect(gitProgressParts('remote: Counting objects:  50% (4/8)')).toEqual({
      phase: 'Counting objects 50%',
      transfer: null,
    });
    expect(gitProgressParts("Cloning into 'tools'...")).toEqual({
      phase: "Cloning into 'tools'...",
      transfer: null,
    });
  });

  it('gives each download row a status glyph and a short label', () => {
    const page = new SetupPage();
    page.checks = {
      tools: check('match', { commitDate: '2026-11-01' }),
      siteImages: check('otherRepo', { remote: 'x' }),
      homebrew: check('noGit'),
    };
    expect(page.rowStatus('tools')).toEqual({
      state: 'done',
      text: 'Last updated 2026-11-01',
    });
    expect(page.rowStatus('siteImages')).toEqual({
      state: 'warn',
      text: 'Another repo, change in Folders',
    });
    expect(page.rowStatus('homebrew')).toEqual({
      state: 'warn',
      text: 'Not a git folder, change in Folders',
    });
    expect(page.rowStatus('images')).toEqual({
      state: 'pending',
      text: 'Not downloaded yet',
    });

    page.runs = {
      tools: { state: 'done', percent: 100, message: 'Downloaded' },
      images: {
        state: 'warn',
        percent: 100,
        message: 'Locked in Source Data, not updated',
      },
      utils: {
        state: 'failed',
        percent: null,
        message: 'fatal: repo not found',
      },
    };
    expect(page.rowStatus('tools')).toEqual({
      state: 'done',
      text: 'Downloaded',
    });
    expect(page.rowStatus('images')).toEqual({
      state: 'warn',
      text: 'Locked in Source Data, not updated',
    });
    expect(page.rowStatus('utils')).toEqual({
      state: 'failed',
      text: 'fatal: repo not found',
    });
  });
});

describe('Setup components', () => {
  it('renders portable import prompt and imported warnings', () => {
    const page = new SetupPage();
    page.installed = 'C:\\Users\\Me\\AppData\\Roaming\\5e Homebrew Manager';
    page.imported = ['Skipped missing font'];

    const body = stripComments(
      render(SetupImportBanner, { props: { page } }).body,
    );
    expect(body).toContain("Import the installed app's setup?");
    expect(body).toContain(
      'C:\\Users\\Me\\AppData\\Roaming\\5e Homebrew Manager',
    );
    expect(body).toContain('Skipped missing font');
  });

  it('renders URL fields in SetupReposStep and folder notes in SetupFoldersStep', () => {
    const page = new SetupPage();
    const draft = makeDraft();
    page.draft = draft;
    page.checks = {
      tools: check('match', { commitDate: '2026-11-01' }),
      homebrew: check('noGit'),
    };

    const reposBody = stripComments(
      render(SetupReposStep, { props: { page, draft } }).body,
    );
    expect(reposBody).toContain('The GitHub repos to download.');
    expect(reposBody).toContain('(optional)');

    const foldersBody = stripComments(
      render(SetupFoldersStep, { props: { page, draft } }).body,
    );
    expect(foldersBody).toContain('Save all repos under');
    expect(foldersBody).toContain('Has this repo · last commit 2026-11-01');
    expect(foldersBody).toContain('Has files but no git');
  });

  it('renders git version + sync button when git is present, ZIP links when missing', () => {
    const page = new SetupPage();
    const draft = makeDraft();
    page.draft = draft;
    page.git = '2.47.0';

    const withGit = stripComments(
      render(SetupDownloadStep, { props: { page, draft } }).body,
    );
    expect(withGit).toContain('Git installed at v2.47.0');
    expect(withGit).not.toContain('Empty folders get the latest version');
    const sync = actionTag(withGit, 'sync-all');
    expect(sync).not.toBe('');
    // The git note sits after the button, in the bottom action row.
    expect(withGit.indexOf('Git installed at')).toBeGreaterThan(
      withGit.indexOf(sync),
    );
    expect(withGit).toMatch(/setup-repo-columns[^>]*>[\s\S]*?Status/);
    expect(withGit).toContain('step-status-pending');
    expect(withGit).toContain('Not downloaded yet');

    page.runs = {
      tools: {
        state: 'running',
        percent: 38,
        message: 'Receiving objects:  38% (1/3), 1.20 GiB | 3.00 MiB/s',
      },
    };
    const running = stripComments(
      render(SetupDownloadStep, { props: { page, draft } }).body,
    );
    expect(running).toContain('step-status-running');
    expect(running).toContain('Receiving objects 38%');
    expect(running).toContain('1.20 GiB · 3.00 MiB/s');

    page.git = null;
    const noGit = stripComments(
      render(SetupDownloadStep, { props: { page, draft } }).body,
    );
    expect(noGit).toContain('Git needs to be installed on your machine.');
    expect(noGit).toContain('ZIP');
    expect(hasAction(noGit, 'sync-all')).toBe(false);
  });

  it('enables the default-settings deploy only once git and node are found', () => {
    const page = new SetupPage();
    const draft = makeDraft();
    page.draft = draft;
    page.git = '2.47.0';
    page.node = null;

    const blocked = render(SetupStart, { props: { page, draft } }).body;
    expect(blocked).toContain('Needs Node.js installed.');
    expect(isDisabled(actionTag(blocked, 'quick-start'))).toBe(true);

    page.node = '22.12.0';
    const ready = render(SetupStart, { props: { page, draft } }).body;
    expect(ready).toContain('deploys the site to');
    expect(ready).toContain('Node.js 22.12.0 installed');
    const quickStart = actionTag(ready, 'quick-start');
    expect(quickStart).not.toBe('');
    expect(isDisabled(quickStart)).toBe(false);
    expect(hasAction(ready, 'customize')).toBe(true);
  });

  it('asks whether you use Foundry on the start screen', () => {
    const page = new SetupPage();
    const draft = makeDraft();
    try {
      const on = render(SetupStart, { props: { page, draft } }).body;
      expect(actionTag(on, 'toggle-foundry')).toMatch(/\schecked/);

      foundryEnabled.set(false);
      const off = render(SetupStart, { props: { page, draft } }).body;
      expect(actionTag(off, 'toggle-foundry')).not.toMatch(/\schecked/);
      expect(off).toContain('turn this on later in Settings');
    } finally {
      foundryEnabled.set(true);
    }
  });

  it('renders deploy folder lists and finish error in SetupDeployStep', () => {
    const page = new SetupPage();
    const draft = makeDraft();
    page.draft = draft;
    page.finishError = 'Could not save settings';

    const body = stripComments(
      render(SetupDeployStep, { props: { page, draft } }).body,
    );
    expect(body).toContain('Deploy site to');
    expect(body).toContain('Deploy homebrew files to');
    expect(body).toContain('Could not save settings');
  });
});
