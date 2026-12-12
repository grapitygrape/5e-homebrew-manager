// Generated copy of 5etools-rebuild src/table/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table — the tables renderer: resolved records (resolve.ts) →
 * TableView → output. Built to match upstream's tables page;
 * scripts/table-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { tableBodyHtml, tableToHtml } from './html.ts';
export { tableToClipboard, tableToText } from './text.ts';
export { tableToMarkdown, type MarkdownOptions } from './markdown.ts';
export { tableToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
