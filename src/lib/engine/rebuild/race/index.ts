// Generated copy of 5etools-rebuild src/race/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race — the race (species) renderer: resolved race records
 * (resolve.ts) → RaceView → output. Built to match upstream's races page;
 * scripts/race-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export * from './height-weight.ts';
export { raceBodyHtml, raceToHtml } from './html.ts';
export { raceToClipboard, raceToText } from './text.ts';
export { raceToMarkdown, type MarkdownOptions } from './markdown.ts';
export { raceToDiscordEmbed } from './discord.ts';
