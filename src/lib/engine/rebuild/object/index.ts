// Generated copy of 5etools-rebuild src/object/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object — the objects renderer: resolved records (resolve.ts) →
 * ObjectView → output, and `objectEmbed` for objects shown in other
 * records. Built to match upstream's objects page;
 * scripts/object-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { objectBodyHtml, objectToHtml } from './html.ts';
export { objectToClipboard, objectToText } from './text.ts';
export { objectToMarkdown, type MarkdownOptions } from './markdown.ts';
export { objectCard, objectToDiscordEmbed } from './discord.ts';
