// Generated copy, edits will be replaced.
/**
 * src/loottable — a file's linked loot tables: records, one per source
 * (resolve.ts) → LootTableView → output, through the shared simple-record
 * printers (src/core/simple-record.ts).
 */
export * from './resolve.ts';
export * from './view.ts';
export {
  simpleRecordToClipboard as lootTableToClipboard,
  simpleRecordToDiscordEmbed as lootTableToDiscordEmbed,
  simpleRecordToHtml as lootTableToHtml,
  simpleRecordToMarkdown as lootTableToMarkdown,
  simpleRecordToText as lootTableToText,
} from '../core/simple-record.ts';
