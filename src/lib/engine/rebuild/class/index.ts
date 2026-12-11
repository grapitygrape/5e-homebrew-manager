// Generated copy of 5etools-rebuild src/class/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class — the class renderer: class and subclass records, as the
 * loader leaves them (resolve.ts) → ClassView / SubclassView → output.
 * Built to match upstream's class page; scripts/class-parity.ts checks it
 * against upstream's own renderer.
 */
export * from './format.ts';
export * from './view.ts';
export * from './doc.ts';
export {
  classBodyHtml,
  classToHtml,
  subclassToHtml,
  classPageHtml,
} from './html.ts';
export {
  classToClipboard,
  classToText,
  subclassToClipboard,
  subclassToText,
} from './text.ts';
export {
  classToMarkdown,
  subclassToMarkdown,
  type MarkdownOptions,
} from './markdown.ts';
export { classToDiscordEmbed, subclassToDiscordEmbed } from './discord.ts';
