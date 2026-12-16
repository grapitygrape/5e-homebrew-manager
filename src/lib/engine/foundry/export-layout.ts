/**
 * engine/foundry/export-layout.ts — how an export looks in the Compendium
 * sidebar: the book's folder colour, the spell-level folders' gradient,
 * where the book's folder sits, and the URL a site image gets in Foundry.
 *
 * Pure. The bridge places and colours what these decide
 * (foundry-homebrew-bridge/scripts/write.js); Settings → Foundry export
 * turns the colours off and names a parent folder.
 */
import type { SourceRepo } from '#lib/data/config.ts';
import { siteImageHref } from '#lib/engine/json-renderer/core/links.ts';

/** `#rrggbb` for an HSL colour (h in degrees, s and l 0–100). */
export function hslHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** FNV-1a, 32 bits: a stable hash of a book's source. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * A book's sidebar folder colour, from its source: the same for every export
 * of the book, a different hue for each book, and dark enough for the
 * sidebar's light folder names (saturation 40%, lightness 30%).
 */
export const bookColor = (source: string): string =>
  hslHex(hash(source.trim().toLowerCase()) % 360, 40, 30);

/** The spell-level folders' gradient, cantrips (lightest) to 9th level
 * (darkest), in the purple dnd5e's own spell compendia use. */
export function spellLevelColors(count: number): string[] {
  const top = 56;
  const bottom = 24;
  return Array.from({ length: count }, (_, i) =>
    hslHex(275, 30, count > 1 ? top - ((top - bottom) * i) / (count - 1) : top),
  );
}

interface ColorableFolder {
  folder: string | null;
  sort: number;
  color: string | null;
}

/** A spell compendium's folders with the top level (the spell levels) in
 * the gradient, by their order. Subfolders keep theirs. */
export function colorSpellFolders<T extends ColorableFolder>(folders: T[]): T[] {
  const top = folders
    .filter((f) => !f.folder)
    .sort((a, b) => a.sort - b.sort);
  const colors = spellLevelColors(top.length);
  const byFolder = new Map(top.map((f, i) => [f, colors[i]]));
  return folders.map((f) =>
    byFolder.has(f) ? { ...f, color: byFolder.get(f)! } : f,
  );
}

/**
 * The Compendium sidebar folder an export asks for, as names outermost
 * first: the request's (null or '' for none), else the book's title, inside
 * `parent` (Settings → Foundry export) when one is set.
 */
export function sidebarFolder(
  folder: string | string[] | null | undefined,
  title: string,
  parent = '',
): string[] {
  const list =
    folder === undefined
      ? [parent, title]
      : Array.isArray(folder)
        ? folder
        : [folder ?? ''];
  return list.map((n) => n.trim()).filter(Boolean);
}

/** The raw-file root GitHub serves a repo's default branch from. */
function githubRawRoot(url: string): string | null {
  const m = /^(?:https?:\/\/github\.com\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
    url.trim(),
  );
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/` : null;
}

/**
 * A site image's URL, from its path in the site's data ("decks/…/card.webp"),
 * where the site itself loads it from: the images repo on GitHub when it
 * isn't downloaded (as Prepare points the site there), else the public
 * site's `img/` (Settings → Tools URL). None when the site has no public
 * address: Foundry couldn't load a local path.
 */
export function siteImageUrl(
  toolsUrl: string,
  images?: Pick<SourceRepo, 'url' | 'download'>,
): ((path: string) => string | undefined) | undefined {
  const raw =
    images?.url && images.download === false ? githubRawRoot(images.url) : null;
  if (raw) return (path) => (path ? raw + path.replace(/^\/+/, '') : undefined);
  const base = toolsUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return undefined;
  const href = siteImageHref(base);
  return (path) => href(path.replace(/^\/+/, '')) ?? undefined;
}
