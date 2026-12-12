// Generated copy of 5etools-rebuild src/charoption/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption — the character creation options renderer (upstream's
 * Renderer.charoption): resolved records (resolve.ts) → CharoptionView →
 * output. Built to match upstream's character creation options page;
 * scripts/charoption-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { charoptionBodyHtml, charoptionToHtml } from './html.ts';
export { charoptionToClipboard, charoptionToText } from './text.ts';
export { charoptionToMarkdown, type MarkdownOptions } from './markdown.ts';
export { charoptionToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
