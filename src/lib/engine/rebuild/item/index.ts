// Generated copy of 5etools-rebuild src/item/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item — the item renderer: resolved item records (resolve.ts) →
 * ItemView → output. Built to match upstream's item page;
 * scripts/item-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './format.ts';
export * from './entries.ts';
export * from './view.ts';
export * from './doc.ts';
export { itemBodyHtml, itemToHtml } from './html.ts';
export { itemToClipboard, itemToText } from './text.ts';
export { itemToMarkdown, type MarkdownOptions } from './markdown.ts';
export { itemToDiscordEmbed } from './discord.ts';
