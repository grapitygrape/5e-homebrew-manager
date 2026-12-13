// Generated copy, edits will be replaced.
/**
 * src/recipe/embed.ts — a recipe inside other records' text (a
 * `statblock` entry): its compact view as blocks, and the embed resolver.
 * scripts/recipe-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { recipeBlocks, toRecipeDoc } from './doc.ts';
import {
  toRecipeView,
  type RecipeData,
  type RecipeStyle,
  type RecipeView,
} from './view.ts';

/** Renderer.recipe.getBodyHtml: the page's body, without the fluff. */
export const recipeToBlocks = (view: RecipeView): Block[] =>
  recipeBlocks(toRecipeDoc(view));

export const recipeEmbed = (
  recipes: Iterable<RecipeData>,
  opts: { style: RecipeStyle },
): EmbedResolver =>
  pageEmbed(['recipe'], recipes, (r) => recipeToBlocks(toRecipeView(r, opts)));
