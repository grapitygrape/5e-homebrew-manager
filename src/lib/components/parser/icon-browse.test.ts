/** Tests for browsing Foundry's icon index: one folder at a time, or by search. */
import { describe, it, expect } from 'vitest';
import { folderView, searchIcons } from './icon-browse.ts';

const ICONS = [
  'icons/svg/d20.svg',
  'icons/weapons/axes/hatchet.webp',
  'icons/weapons/bow.webp',
  'icons/weapons/swords/blade.webp',
];

describe('folderView', () => {
  it('lists the subfolders and the files directly in a folder', () => {
    expect(folderView(ICONS, 'icons/weapons')).toEqual({
      folders: ['axes', 'swords'],
      files: ['icons/weapons/bow.webp'],
    });
    expect(folderView(ICONS, 'icons').folders).toEqual(['svg', 'weapons']);
  });
});

describe('searchIcons', () => {
  it('matches file names, ignoring case', () => {
    expect(searchIcons(ICONS, 'BLADE')).toEqual([
      'icons/weapons/swords/blade.webp',
    ]);
  });

  it('matches every word anywhere in the path', () => {
    expect(searchIcons(ICONS, 'blade swords')).toEqual([
      'icons/weapons/swords/blade.webp',
    ]);
    expect(searchIcons(ICONS, 'weapons')).toHaveLength(3);
  });

  it('stops at the limit', () => {
    expect(searchIcons(ICONS, 'icons', 2)).toHaveLength(2);
  });
});
