// Generated copy of 5etools-rebuild src/creature/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature — the creature renderer: resolved creature records →
 * CreatureView → output. Built to match upstream's bestiary page;
 * scripts/creature-parity.ts checks it against upstream's own renderer.
 */
export * from './format.ts';
export * from './entries.ts';
export * from './view.ts';
export * from './doc.ts';
export { creatureBodyHtml, creatureToHtml } from './html.ts';
export { creatureToClipboard, creatureToText } from './text.ts';
export { creatureToMarkdown, type MarkdownOptions } from './markdown.ts';
export { creatureCard, creatureToDiscordEmbed } from './discord.ts';
