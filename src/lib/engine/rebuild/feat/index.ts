// Generated copy of 5etools-rebuild src/feat/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat — the feat renderer: resolved feat records (resolve.ts) →
 * FeatView → output. Built to match upstream's feats page;
 * scripts/feat-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './format.ts';
export * from './view.ts';
export * from './doc.ts';
export { featBodyHtml, featToHtml } from './html.ts';
export { featToClipboard, featToText } from './text.ts';
export { featToMarkdown, type MarkdownOptions } from './markdown.ts';
export { featToDiscordEmbed } from './discord.ts';
