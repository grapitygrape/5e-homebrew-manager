// Generated copy, edits will be replaced.
/**
 * src/recipe/resolve.ts — raw recipe data into the records the recipes page
 * and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.recipe, one file; src/core/page-records.ts), with each
 * recipe's `_fullIngredients` and `_fullEquipment` filled in from its
 * amounts, as the loader's Renderer.recipe.populateFullIngredients does.
 * The loader also merges each recipe's fluff into it; fluff isn't built
 * yet.
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import { fluffOf, type FluffIndex } from '../core/fluff.ts';
import type { Rec } from '../core/copy.ts';
import { applyAllProperties } from '../core/properties.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedRecipe = PageRecord;

/** data/recipes.json, or any file with an `recipe` array. */
export interface RecipeFile {
  recipe?: Rec[];
  _meta?: Rec;
}

export interface RecipeResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
  /** The fluff files' records (src/core/fluff.ts): each recipe's fluff is
   * merged into it as `fluff`, as upstream's loader does
   * (DataTypeLoaderMergedFluffBase). Without it, `fluff` is left as
   * written. */
  fluff?: FluffIndex;
}

export interface BrewRecipeOptions extends RecipeResolveOptions {
  /** The site's file (data/recipes.json), for `_copy` bases. */
  site?: RecipeFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: RecipeFile[];
}

/** The site's recipes, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveRecipes(
  data: RecipeFile,
  opts: RecipeResolveOptions = {},
): ResolvedRecipe[] {
  return resolvePageRecords(data.recipe ?? [], 'recipe', {
    onMissing: 'throw',
    audit: opts.audit,
  }).map((r) => withFluff(withFullIngredients(r), opts.fluff));
}

/** The recipe's fluff merged in, without its name and source. */
function withFluff(rec: ResolvedRecipe, index?: FluffIndex): ResolvedRecipe {
  if (!index) return rec;
  const fluff = fluffOf(rec, 'recipeFluff', index);
  if (!fluff) return rec;
  const { name: _n, source: _s, ...rest } = fluff;
  return { ...rec, fluff: rest };
}

/** Renderer.recipe.populateFullIngredients: the ingredients (and
 * equipment) with every `{=amountN/mods}` filled from its own entry. */
function withFullIngredients(rec: ResolvedRecipe): ResolvedRecipe {
  return {
    ...rec,
    _fullIngredients: applyAllProperties(structuredClone(rec.ingredients)),
    ...(rec.equipment
      ? { _fullEquipment: applyAllProperties(structuredClone(rec.equipment)) }
      : {}),
  };
}

/** One homebrew file's recipes. */
export function resolveBrewRecipes(
  brew: RecipeFile,
  opts: BrewRecipeOptions = {},
): ResolvedRecipe[] {
  return resolvePageRecords(brew.recipe ?? [], 'recipe', {
    fallback: filesFinder('recipe', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  }).map((r) => withFluff(withFullIngredients(r), opts.fluff));
}
