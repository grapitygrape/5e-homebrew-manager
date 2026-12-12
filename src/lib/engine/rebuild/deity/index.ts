// Generated copy of 5etools-rebuild src/deity/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity — the deities renderer: resolved records (resolve.ts) →
 * DeityView → output. Built to match upstream's deities page;
 * scripts/deity-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { deityBodyHtml, deityToHtml } from './html.ts';
export { deityToClipboard, deityToText } from './text.ts';
export { deityToMarkdown, type MarkdownOptions } from './markdown.ts';
export { deityToDiscordEmbed } from './discord.ts';
