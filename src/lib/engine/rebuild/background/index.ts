// Generated copy of 5etools-rebuild src/background/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background — the background renderer: resolved background records
 * (resolve.ts) → BackgroundView → output. Built to match upstream's
 * backgrounds page; scripts/background-parity.ts checks it against
 * upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { backgroundBodyHtml, backgroundToHtml } from './html.ts';
export { backgroundToClipboard, backgroundToText } from './text.ts';
export { backgroundToMarkdown, type MarkdownOptions } from './markdown.ts';
export { backgroundToDiscordEmbed } from './discord.ts';
