// Generated copy of 5etools-rebuild src/core/links.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/links.ts — where a reference lives on a 5etools site, for the
 * `href` option every output takes.
 *
 * Ported from upstream's Renderer.utils.getTagMeta (js/render.js): each tag
 * names a page, and the hash is the name and source, lowercased and
 * URI-encoded, joined by "_" (UrlUtil.encodeForHash). Tags whose hash needs
 * more than that (subclasses, class features, deities, quick reference)
 * link to nothing rather than to the wrong place.
 */
import type { RefNode } from './doc.ts';

const PAGES: Record<string, string> = {
  spell: 'spells.html',
  item: 'items.html',
  condition: 'conditionsdiseases.html',
  disease: 'conditionsdiseases.html',
  status: 'conditionsdiseases.html',
  background: 'backgrounds.html',
  race: 'races.html',
  optfeature: 'optionalfeatures.html',
  reward: 'rewards.html',
  feat: 'feats.html',
  psionic: 'psionics.html',
  object: 'objects.html',
  boon: 'cultsboons.html',
  cult: 'cultsboons.html',
  trap: 'trapshazards.html',
  hazard: 'trapshazards.html',
  variantrule: 'variantrules.html',
  table: 'tables.html',
  vehicle: 'vehicles.html',
  vehupgrade: 'vehicles.html',
  action: 'actions.html',
  language: 'languages.html',
  charoption: 'charcreationoptions.html',
  recipe: 'recipes.html',
  crochet: 'homecrafts.html',
  deck: 'decks.html',
  facility: 'bastions.html',
  creature: 'bestiary.html',
  class: 'classes.html',
};

/** upstream's String.prototype.toUrlified. */
const urlified = (s: string) =>
  encodeURIComponent(s.toLowerCase()).toLowerCase();

/** The page and hash for `ref` ("spells.html#fireball_xphb"), or null. */
export function sitePath(ref: RefNode): string | null {
  const page = PAGES[ref.tag];
  if (!page || !ref.name || !ref.source) return null;
  return `${page}#${urlified(ref.name)}_${urlified(ref.source)}`;
}

/**
 * An `href` for a 5etools site at `base` ("https://5e.tools/", or "" for
 * paths relative to the page). References it can't place get no link.
 */
export function siteHref(base = ''): (ref: RefNode) => string | null {
  const root = base && !base.endsWith('/') ? `${base}/` : base;
  return (ref) => {
    const path = sitePath(ref);
    return path ? root + path : null;
  };
}
