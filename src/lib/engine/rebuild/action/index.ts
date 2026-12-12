// Generated copy of 5etools-rebuild src/action/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action — the actions renderer: resolved records (resolve.ts) →
 * ActionView → output. Built to match upstream's actions page;
 * scripts/action-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { actionBodyHtml, actionToHtml } from './html.ts';
export { actionToClipboard, actionToText } from './text.ts';
export { actionToMarkdown, type MarkdownOptions } from './markdown.ts';
export { actionToDiscordEmbed } from './discord.ts';
