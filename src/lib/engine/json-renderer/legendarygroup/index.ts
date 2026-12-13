// Generated copy, edits will be replaced.
/**
 * src/legendarygroup — legendary groups: resolved records (resolve.ts, on
 * the creature resolver) → LegendaryGroupView → output, through the
 * shared simple-record printers (src/core/simple-record.ts). Built to
 * match upstream's legendary group hover;
 * scripts/legendarygroup-parity.ts checks it.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export * from './embed.ts';
export {
  simpleRecordToClipboard as legendaryGroupToClipboard,
  simpleRecordToDiscordEmbed as legendaryGroupToDiscordEmbed,
  simpleRecordToHtml as legendaryGroupToHtml,
  simpleRecordToMarkdown as legendaryGroupToMarkdown,
  simpleRecordToText as legendaryGroupToText,
} from '../core/simple-record.ts';
