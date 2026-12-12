// Generated copy of 5etools-rebuild src/cultboon/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon — the cults and boons renderer (the page's two arrays:
 * `cult`, `boon`; upstream's Renderer.cultboon): resolved records
 * (resolve.ts) → CultBoonView → output. Built to match upstream's cults
 * and boons page; scripts/cultboon-parity.ts checks it against
 * upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { cultBoonBodyHtml, cultBoonToHtml } from './html.ts';
export { cultBoonToClipboard, cultBoonToText } from './text.ts';
export { cultBoonToMarkdown, type MarkdownOptions } from './markdown.ts';
export { cultBoonToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
export * from './coverage.ts';
