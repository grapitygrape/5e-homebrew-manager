// Generated copy of 5etools-rebuild src/spell/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell — the starter spell renderer: spell data → SpellView →
 * output. Built to match upstream's spell page; scripts/spell-parity.ts checks
 * it against upstream's own renderer.
 */
export * from './format.ts';
export * from './view.ts';
export * from './sources.ts';
export * from './footer.ts';
export * from './doc.ts';
export { spellBodyHtml, spellToHtml } from './html.ts';
export { spellToClipboard, spellToText } from './text.ts';
export { spellToMarkdown, type MarkdownOptions } from './markdown.ts';
export {
  DISCORD_LIMITS,
  embedLength,
  spellToDiscordEmbed,
  type DiscordEmbed,
} from './discord.ts';
