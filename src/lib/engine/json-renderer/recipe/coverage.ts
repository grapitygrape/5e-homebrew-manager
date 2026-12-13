// Generated copy, edits will be replaced.
/**
 * src/recipe/coverage.ts — every property a recipe can have, and what we
 * do with it: shown (the RecipeView field that carries it) or hidden (and
 * why).
 *
 * scripts/recipe-coverage.ts fails when the 5etools-utils schema (site or
 * homebrew) has a property this list doesn't, or the site's data has one
 * that's in neither.
 */
import type { RecipeView } from './view.ts';

export type PropCoverage = { shown: keyof RecipeView } | { hidden: string };

const FLUFF =
  'how its fluff is found (src/core/fluff.ts); the resolver merges it in as `fluff`';
const FILTER = "a filter on upstream's list; its page doesn't show it";

export const RECIPE_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  time: { shown: 'times' },
  makes: { shown: 'makes' },
  serves: { shown: 'serves' },
  ingredients: { shown: 'ingredients' },
  equipment: { shown: 'equipment' },
  noteCook: { shown: 'cooksNotes' },
  instructions: { shown: 'instructions' },
  otherSources: { shown: 'sourceNotes' },
  referenceSources: { shown: 'sourceNotes' },

  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
  alias: { hidden: "search data; upstream's page doesn't show it" },
  type: { hidden: FILTER },
  diet: { hidden: FILTER },
  miscTags: { hidden: FILTER },
  allergenGroups: { hidden: FILTER },
  dishTypes: { hidden: FILTER },
  hasFluff: { hidden: FLUFF },
  hasFluffImages: { hidden: FLUFF },
  fluff: { shown: 'image' },
  foundryImg: { hidden: 'Foundry export data' },
  foundryAdvice: { hidden: 'Foundry export data' },
};
