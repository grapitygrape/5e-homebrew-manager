// Generated copy, edits will be replaced.
/**
 * src/recipe/view.ts — a recipe as plain display data.
 *
 * Every output builds from a RecipeView. Upstream's page
 * (js/render-recipes.js, RenderRecipes.getRenderedRecipe, on
 * Renderer.recipe.getRecipeRenderableEntriesMeta) shows the name, the
 * times, what it makes and serves, the ingredients, the equipment, the
 * cook's notes (a sidebar), the instructions and the source.
 * scripts/recipe-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { toTitleCase } from '../core/case.ts';
import type { Entry } from '../core/types.ts';
import { commonSuffixWords } from '../core/words.ts';
import type { ResolvedRecipe } from './resolve.ts';

export type RecipeStyle = 'classic' | 'one';

type Minutes = number | { min: number; max: number };

/** A recipe record: the loose shape both upstream's loaded records and our
 * ResolvedRecipe fit. */
export interface RecipeData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  time?: Record<string, Minutes>;
  makes?: string;
  serves?: { min?: number; max?: number; exact?: number; note?: string };
  ingredients?: Entry[];
  _fullIngredients?: Entry[];
  _fullEquipment?: Entry[];
  equipment?: Entry[];
  noteCook?: Entry[];
  instructions?: Entry[];
  _scaleFactor?: number;
  /** Merged in by the resolver (resolve.ts). */
  fluff?: { entries?: Entry[]; images?: Entry[] };
  [k: string]: unknown;
}

export interface RecipeView {
  name: string;
  source: string;
  page?: number;
  style: RecipeStyle;
  versionOf?: { name: string; source: string };
  /** "Total Time", "Preparation Time", …, with "1 hour 30 minutes". */
  times: { label: string; value: string }[];
  /** "one 8 by 8-inch casserole"; "" when not given. May hold tags. */
  makes: string;
  /** "4 to 6"; "" when not given. */
  serves: string;
  ingredients: Entry[];
  equipment: Entry[];
  cooksNotes: Entry[];
  instructions: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
  /** The first picture of its merged fluff, which the page shows above
   * the recipe (RenderRecipes._getFluffHtml); absent without one. */
  image?: Entry;
}

/** Parser.getMinutesToFull: 90 → "1 hour 30 minutes". */
export function minutesToFull(mins: number): string {
  const days = Math.floor(mins / (24 * 60));
  mins %= 24 * 60;
  const hours = Math.floor(mins / 60);
  mins %= 60;
  return [
    days ? `${days} day${days > 1 ? 's' : ''}` : null,
    hours ? `${hours} hour${hours > 1 ? 's' : ''}` : null,
    mins ? `${mins} minute${mins > 1 ? 's' : ''}` : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Renderer.recipe._getEntryMetasTime: total, preparation and cooking
 * first, then any others; a range shares its unit ("20 to 30 minutes"). */
export function recipeTimes(time: RecipeData['time']): RecipeView['times'] {
  if (!time || !Object.keys(time).length) return [];
  return [...new Set(['total', 'preparation', 'cooking', ...Object.keys(time)])]
    .filter((prop) => time[prop])
    .map((prop) => {
      const v = time[prop];
      const pts =
        typeof v === 'object' && v.min != null && v.max != null
          ? [minutesToFull(v.min), minutesToFull(v.max)]
          : [minutesToFull(v as number)];
      const suffix = commonSuffixWords(pts);
      const value =
        pts
          .map((p) => (suffix.length ? p.slice(0, -suffix.length) : p))
          .join(' to ') + suffix;
      return { label: `${toTitleCase(prop)} Time`, value };
    });
}

/** `ent`: one record from `resolveRecipes` / `resolveBrewRecipes` (or
 * upstream's loaded record). */
export function toRecipeView(
  ent: ResolvedRecipe | RecipeData,
  { style }: { style: RecipeStyle },
): RecipeView {
  const r = ent as RecipeData;
  const base =
    r._versionBase_isVersion &&
    typeof r._versionBase_name === 'string' &&
    typeof r._versionBase_source === 'string'
      ? { name: r._versionBase_name, source: r._versionBase_source }
      : undefined;
  const s = r.serves;
  return {
    name: r._displayName || r.name,
    source: r.source,
    page: r.page,
    style,
    ...(base ? { versionOf: base } : {}),
    times: recipeTimes(r.time),
    makes: r.makes
      ? `${r._scaleFactor ? `${r._scaleFactor}× ` : ''}${r.makes}`
      : '',
    serves: s
      ? `${s.min ?? s.exact}${s.min != null ? ' to ' : ''}${s.max ?? ''}${s.note ? ` ${s.note}` : ''}`
      : '',
    ingredients: r._fullIngredients ?? r.ingredients ?? [],
    equipment: r._fullEquipment ?? [],
    cooksNotes: r.noteCook ?? [],
    instructions: r.instructions ?? [],
    sourceNotes: sourceNotes(r as FooterProps, { tag: 'recipe' }),
    ...(r.fluff?.images?.[0] ? { image: r.fluff.images[0] } : {}),
  };
}
