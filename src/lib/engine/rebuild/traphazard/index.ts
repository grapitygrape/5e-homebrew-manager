// Generated copy of 5etools-rebuild src/traphazard/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard — the traps and hazards renderer (the page's two arrays:
 * `trap`, `hazard`; upstream's Renderer.traphazard): resolved records
 * (resolve.ts) → TrapHazardView → output. Built to match upstream's traps
 * and hazards page; scripts/traphazard-parity.ts checks it against
 * upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { trapHazardBodyHtml, trapHazardToHtml } from './html.ts';
export { trapHazardToClipboard, trapHazardToText } from './text.ts';
export { trapHazardToMarkdown, type MarkdownOptions } from './markdown.ts';
export { trapHazardToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
