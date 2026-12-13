// Generated copy, edits will be replaced.
/**
 * src/recipe/markdown.ts — a recipe as Markdown, for Obsidian or Discord.
 * Laid out top to bottom: name, the lines, ingredients, equipment, cook's
 * notes, instructions, then the source.
 */
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { recipeBlocks, toRecipeDoc, type RecipeDoc } from './doc.ts';
import type { RecipeView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function recipeToMarkdown(view: RecipeView, o: MarkdownOptions): string {
  const doc = toRecipeDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the recipe, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  return [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    title,
    mdBlocks(recipeBlocks(doc), o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: RecipeDoc): string {
  const q = (s: string) => JSON.stringify(s);
  return `---\n${[`name: ${q(doc.name)}`, `source: ${q(doc.source)}`].join('\n')}\n---`;
}
