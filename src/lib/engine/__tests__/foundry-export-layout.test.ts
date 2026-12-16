/**
 * How an export looks in Foundry's Compendium sidebar
 * (engine/foundry/export-layout.ts): the book folder's colour, the spell
 * levels' gradient, the parent folder from Settings, and site image URLs.
 */
import { describe, it, expect } from 'vitest';
import {
  bookColor,
  colorSpellFolders,
  hslHex,
  sidebarFolder,
  siteImageUrl,
  spellLevelColors,
} from '../foundry/export-layout.ts';

/** Relative luminance of `#rrggbb`, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('folder colours', () => {
  it('converts HSL to hex', () => {
    expect(hslHex(0, 100, 50)).toBe('#ff0000');
    expect(hslHex(120, 100, 25)).toBe('#008000');
    expect(hslHex(0, 0, 100)).toBe('#ffffff');
  });

  it("gives each book a stable colour of its own, dark enough for the sidebar's light text", () => {
    const a = bookColor('TestBook');
    expect(a).toMatch(/^#[0-9a-f]{6}$/);
    expect(bookColor(' testbook ')).toBe(a);
    expect(bookColor('OtherBook')).not.toBe(a);
    for (const s of ['TestBook', 'OtherBook', 'ThirdTome', 'X'])
      // White text on it: contrast of at least 4.5 to 1.
      expect((1.05 / (luminance(bookColor(s)) + 0.05)) >= 4.5).toBe(true);
  });

  it('shades the spell levels from light to dark', () => {
    const colors = spellLevelColors(10);
    expect(colors).toHaveLength(10);
    const lum = colors.map(luminance);
    for (let i = 1; i < lum.length; i++)
      expect(lum[i]).toBeLessThan(lum[i - 1]);
    expect(spellLevelColors(1)).toHaveLength(1);
  });

  it('colours only the top-level folders, in their order', () => {
    const f = (id: string, sort: number, folder: string | null = null) => ({
      _id: id,
      folder,
      sort,
      color: null as string | null,
    });
    const out = colorSpellFolders([f('b', 2), f('a', 1), f('sub', 1, 'a')]);
    const [b, a, sub] = out;
    expect(luminance(a.color!)).toBeGreaterThan(luminance(b.color!));
    expect(sub.color).toBeNull();
  });
});

describe('sidebarFolder', () => {
  it("puts the book's folder inside the parent from Settings", () => {
    expect(sidebarFolder(undefined, 'Test Book', ' Homebrew Manager ')).toEqual([
      'Homebrew Manager',
      'Test Book',
    ]);
    expect(sidebarFolder(undefined, 'Test Book', '')).toEqual(['Test Book']);
    // A folder the request names is used as it is.
    expect(sidebarFolder('Mine', 'Test Book', 'Homebrew Manager')).toEqual(['Mine']);
    expect(sidebarFolder(null, 'Test Book', 'Homebrew Manager')).toEqual([]);
  });
});

describe('siteImageUrl', () => {
  it("serves from the public site's img/ folder", () => {
    const url = siteImageUrl('https://tools.example/')!;
    expect(url('decks/test/card.webp')).toBe('https://tools.example/img/decks/test/card.webp');
  });

  it('serves from GitHub when the images are not downloaded', () => {
    const url = siteImageUrl('https://tools.example', {
      url: 'https://github.com/someone/some-img.git',
      download: false,
    })!;
    expect(url('decks/a.webp')).toBe(
      'https://raw.githubusercontent.com/someone/some-img/HEAD/decks/a.webp',
    );
    // Downloaded: the site serves them itself.
    expect(
      siteImageUrl('https://tools.example', {
        url: 'https://github.com/someone/some-img',
        download: true,
      })!('a.webp'),
    ).toBe('https://tools.example/img/a.webp');
  });

  it('gives none without a public address', () => {
    expect(siteImageUrl('')).toBeUndefined();
    expect(siteImageUrl('C:/sites/tools')).toBeUndefined();
  });
});
