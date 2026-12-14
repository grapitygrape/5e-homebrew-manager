// Generated copy, edits will be replaced.
/**
 * src/item — the item renderer: resolved item records (resolve.ts) →
 * ItemView → output. Built to match upstream's item page;
 * scripts/item-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './format.ts';
export * from './entries.ts';
export * from './exclude.ts';
export * from './view.ts';
export * from './doc.ts';
export { itemBodyHtml, itemToHtml } from './html.ts';
export { itemToClipboard, itemToText } from './text.ts';
export { itemToMarkdown, type MarkdownOptions } from './markdown.ts';
export { itemToDiscordEmbed } from './discord.ts';
