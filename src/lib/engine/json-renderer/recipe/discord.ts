// Generated copy, edits will be replaced.
/**
 * src/recipe/discord.ts — a recipe as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The times, makes and serves as inline fields; the ingredients,
 * equipment, cook's notes and instructions in the body.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { cooksNotesBlocks, recipePart, toRecipeDoc } from './doc.ts';
import type { RecipeView } from './view.ts';

export function recipeToDiscordEmbed(
  view: RecipeView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toRecipeDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      fields: doc.lines.map((l) => ({
        label: l.label.replace(/:$/, ''),
        value: l.value,
      })),
      body: [
        ...doc.ingredients,
        ...recipePart('Equipment', doc.equipment),
        ...recipePart("Cook's Notes", cooksNotesBlocks(doc)),
        ...doc.body,
      ],
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full recipe',
    },
    opts,
  );
}
