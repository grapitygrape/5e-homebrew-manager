// Generated copy, edits will be replaced.
/**
 * src/recipe — the recipes renderer: resolved records (resolve.ts) →
 * RecipeView → output. Built to match upstream's recipes page;
 * scripts/recipe-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { recipeToHtml } from './html.ts';
export { recipeToClipboard, recipeToText } from './text.ts';
export { recipeToMarkdown, type MarkdownOptions } from './markdown.ts';
export { recipeToDiscordEmbed } from './discord.ts';
export * from './embed.ts';
export * from './coverage.ts';
