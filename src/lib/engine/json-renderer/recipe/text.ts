// Generated copy, edits will be replaced.
/**
 * src/recipe/text.ts — a recipe as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { recipeBlocks, toRecipeDoc } from './doc.ts';
import { recipeToHtml } from './html.ts';
import type { RecipeView } from './view.ts';

export function recipeToText(view: RecipeView, opts: TextOptions = {}): string {
  const doc = toRecipeDoc(view);
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [doc.name, textBlocks(recipeBlocks(doc), opts), foot.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function recipeToClipboard(
  view: RecipeView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: recipeToHtml(view, opts), text: recipeToText(view, opts) };
}
