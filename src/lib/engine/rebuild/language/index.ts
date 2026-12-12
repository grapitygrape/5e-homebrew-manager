// Generated copy of 5etools-rebuild src/language/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language — the languages renderer: resolved records (resolve.ts) →
 * LanguageView → output. Built to match upstream's languages page;
 * scripts/language-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { languageBodyHtml, languageToHtml } from './html.ts';
export { languageToClipboard, languageToText } from './text.ts';
export { languageToMarkdown, type MarkdownOptions } from './markdown.ts';
export { languageToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
export * from './coverage.ts';
