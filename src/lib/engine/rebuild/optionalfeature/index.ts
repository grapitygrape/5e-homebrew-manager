// Generated copy of 5etools-rebuild src/optionalfeature/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature — the optional feature renderer: resolved records
 * (resolve.ts) → OptionalfeatureView → output. Built to match upstream's
 * optional features page; scripts/optionalfeature-parity.ts checks it against
 * upstream's own renderer.
 */
export * from './resolve.ts';
export * from './format.ts';
export * from './view.ts';
export * from './doc.ts';
export { optionalfeatureBodyHtml, optionalfeatureToHtml } from './html.ts';
export { optionalfeatureToClipboard, optionalfeatureToText } from './text.ts';
export { optionalfeatureToMarkdown, type MarkdownOptions } from './markdown.ts';
export { optionalfeatureToDiscordEmbed } from './discord.ts';
