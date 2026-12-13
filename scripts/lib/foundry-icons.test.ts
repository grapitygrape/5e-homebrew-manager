/** Tests for scripts/lib/foundry-icons.ts — finding and serving Foundry's core icons in dev. */
import { describe, it, expect, beforeAll } from 'vitest';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalize } from '../../src/lib/fs/path.ts';
import {
  findIconsRoot,
  iconIndex,
  iconsRootCandidates,
  listIcons,
  resolveIconFile,
} from './foundry-icons.ts';

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

let base = '';
let root = '';
beforeAll(() => {
  base = normalize(mkdtempSync(join(tmpdir(), 'hbm-icons-')));
  root = `${base}/Foundry/App/resources/app/public/icons`;
  mkdirSync(`${base}/Foundry/Data`, { recursive: true });
  mkdirSync(`${root}/weapons/swords`, { recursive: true });
  mkdirSync(`${root}/svg`, { recursive: true });
  writeFileSync(`${root}/weapons/swords/blade.webp`, 'x');
  writeFileSync(`${root}/svg/d20.svg`, '<svg/>');
  writeFileSync(`${root}/readme.txt`, 'not an icon');
  writeFileSync(`${base}/Foundry/Data/secret.webp`, 'x');
});

describe('iconsRootCandidates', () => {
  it('looks for the App folder beside each data folder', () => {
    expect(iconsRootCandidates({}, ['', `${base}/Foundry/Data`])).toEqual([
      root,
    ]);
  });

  it('puts HBM_FOUNDRY_APP first', () => {
    const got = iconsRootCandidates({ HBM_FOUNDRY_APP: 'X:/fvtt' }, [
      `${base}/Foundry/Data`,
    ]);
    expect(got).toEqual(['X:/fvtt/resources/app/public/icons', root]);
  });

  it('has nothing to try without an install', () => {
    expect(iconsRootCandidates({}, [])).toEqual([]);
  });
});

describe('findIconsRoot', () => {
  it('takes the first folder that exists', () => {
    expect(findIconsRoot([`${base}/missing`, root], isDir)).toBe(root);
    expect(findIconsRoot([`${base}/missing`], isDir)).toBeNull();
  });
});

describe('listIcons', () => {
  it('lists image files as Foundry paths', () => {
    expect(listIcons(root)).toEqual([
      'icons/svg/d20.svg',
      'icons/weapons/swords/blade.webp',
    ]);
  });
});

describe('resolveIconFile', () => {
  it('serves files inside the icons folder only', () => {
    expect(resolveIconFile(root, 'icons/weapons/swords/blade.webp')).toBe(
      `${root}/weapons/swords/blade.webp`,
    );
    expect(
      resolveIconFile(root, 'icons/../../../../Data/secret.webp'),
    ).toBeNull();
    expect(
      resolveIconFile(
        root,
        'icons/%2e%2e/%2e%2e/%2e%2e/%2e%2e/Data/secret.webp',
      ),
    ).toBeNull();
    expect(resolveIconFile(root, 'other/x.webp')).toBeNull();
  });
});

describe('iconIndex', () => {
  const config = (on: boolean, dataPath: string) => ({
    app: { foundryEnabled: on, foundryInstalls: [{ urls: [], dataPath }] },
  });

  it('lists the icons of the configured install', () => {
    expect(iconIndex({}, config(true, `${base}/Foundry/Data`), isDir)).toEqual({
      configured: true,
      root,
      icons: ['icons/svg/d20.svg', 'icons/weapons/swords/blade.webp'],
    });
  });

  it('names the folders it tried when none exists', () => {
    expect(
      iconIndex({}, config(true, `${base}/Elsewhere/Data`), isDir),
    ).toEqual({
      configured: true,
      root: null,
      tried: [`${base}/Elsewhere/App/resources/app/public/icons`],
    });
  });

  it('is unconfigured with Foundry off or no install', () => {
    expect(iconIndex({}, config(false, `${base}/Foundry/Data`), isDir)).toEqual(
      {
        configured: false,
      },
    );
    expect(iconIndex({}, {}, isDir)).toEqual({ configured: false });
  });
});
