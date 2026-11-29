import { describe, it, expect } from 'vitest';
import { SOURCE_REPOS, type SourceRepoId } from '$lib/data';
import { configuredLocations } from './configured-locations';

const repos = Object.fromEntries(
  SOURCE_REPOS.map((r) => [r.id, { path: '', url: '' }]),
) as Record<SourceRepoId, { path: string; url: string }>;

describe('configuredLocations', () => {
  it('trims the form values, keeps unset entries, and points at each field', () => {
    const byLabel = Object.fromEntries(
      configuredLocations({
        paths: {
          data: ' D:/data ',
          schema: '',
          guides: '',
          homebrew: '',
          partnered: '',
        },
        repos: {
          ...repos,
          tools: { path: 'C:/tools', url: 'https://x/tools' },
        },
        siteFolders: ['W:/site', ' '],
        homebrewFolders: [],
      }).map((l) => [l.label, l]),
    );
    expect(byLabel['Source data']).toEqual({
      label: 'Source data',
      targets: ['D:/data'],
      field: 'data',
    });
    expect(byLabel['Partnered brews'].targets).toEqual([]);
    expect(byLabel['Tools source repo']).toMatchObject({
      targets: ['C:/tools', 'https://x/tools'],
      field: 'repo-tools-url',
    });
    expect(byLabel['Site deploy folders'].targets).toEqual(['W:/site']);
  });
});
