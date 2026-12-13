// Generated copy, edits will be replaced.
/**
 * src/recipe/html.ts — a recipe as HTML, in our own markup.
 *
 * `recipe recipe-card` is the card layout: a sidebar (`recipe-sidebar`:
 * times, makes and serves, ingredients, equipment, cook's notes) beside
 * the instructions (`recipe-instructions`), as upstream's page lays it
 * out; recipe.css puts them side by side.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { cooksNotesBlocks, recipePart, toRecipeDoc } from './doc.ts';
import type { RecipeView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

export function recipeToHtml(
  view: RecipeView,
  opts: RenderOptions = {},
): string {
  const doc = toRecipeDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const blocks = (b: Parameters<typeof htmlBlocks>[0]) =>
    htmlBlocks(b, opts, level + 1);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const lines = doc.lines.length
    ? `<div class="recipe-lines">${doc.lines
        .map(
          (l) =>
            `<p${attr('data-key', l.key)}><strong>${escapeHtml(l.label)}</strong> ${inline(l.value)}</p>`,
        )
        .join('')}</div>`
    : '';
  const part = (cls: string, html: string) =>
    html ? `<div class="${cls}">${html}</div>` : '';
  const notes = doc.sourceNotes.length
    ? `<p class="recipe-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="recipe recipe-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="recipe-header"><${h} class="recipe-name">${name}</${h}></header>`,
    view.image
      ? `<div class="recipe-image">${blocks(parseEntries(view.image, 0))}</div>`
      : '',
    `<div class="recipe-body">`,
    `<div class="recipe-sidebar">`,
    lines,
    part('recipe-ingredients', blocks(doc.ingredients)),
    part('recipe-equipment', blocks(recipePart('Equipment', doc.equipment))),
    part(
      'recipe-cooks-notes',
      blocks(recipePart("Cook's Notes", cooksNotesBlocks(doc))),
    ),
    `</div>`,
    part('recipe-instructions', blocks(doc.body)),
    `</div>`,
    `<footer class="recipe-footer">`,
    notes,
    `<p class="recipe-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
