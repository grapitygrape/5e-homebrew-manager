/** The gist's repo links and the folders a portable copy starts with. */
import { describe, it, expect } from 'vitest';
import { applySetupDefaults, parseRepoDefaults } from '../setup-defaults.ts';
import type { SetupDraft } from '../setup-service.ts';

const blankDraft = (): SetupDraft => ({
  parent: '',
  repos: {
    tools: { url: '', path: '' },
    siteImages: { url: '', path: '', download: true },
    homebrew: { url: '', path: '' },
    images: { url: '', path: '', download: true },
    utils: { url: '', path: '' },
  },
  siteDeployFolders: [],
  homebrewDeployFolders: [],
});

const gist = parseRepoDefaults({
  schema: 1,
  repos: {
    tools: { url: 'https://github.com/a/tools.git' },
    siteImages: { url: 'https://github.com/a/img.git', download: false },
    utils: { url: '  ' },
    bogus: { url: 'https://github.com/a/bogus.git' },
  },
});

describe('parseRepoDefaults', () => {
  it('keeps known repos with a URL', () => {
    expect(gist).toEqual({
      tools: { url: 'https://github.com/a/tools.git' },
      siteImages: { url: 'https://github.com/a/img.git', download: false },
    });
    expect(parseRepoDefaults('not json')).toEqual({});
  });
});

describe('applySetupDefaults', () => {
  it('fills a portable first run next to the app', () => {
    const draft = blankDraft();
    applySetupDefaults(draft, gist, 'D:/Apps');
    expect(draft.parent).toBe('D:/Apps/repos');
    expect(draft.repos.tools).toEqual({
      url: 'https://github.com/a/tools.git',
      path: 'D:/Apps/repos/5e',
    });
    expect(draft.repos.siteImages.download).toBe(false);
    expect(draft.siteDeployFolders).toEqual(['D:/Apps/site']);
  });

  it('leaves values that are already set', () => {
    const draft = blankDraft();
    draft.repos.tools = { url: 'https://github.com/me/fork', path: 'C:/x/5e' };
    draft.siteDeployFolders = ['W:/5e'];
    applySetupDefaults(draft, gist, 'D:/Apps');
    expect(draft.repos.tools).toEqual({
      url: 'https://github.com/me/fork',
      path: 'C:/x/5e',
    });
    expect(draft.repos.homebrew.path).toBe('');
    expect(draft.siteDeployFolders).toEqual(['W:/5e']);
  });
});
