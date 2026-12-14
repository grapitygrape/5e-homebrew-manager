// Generated copy, edits will be replaced.
/**
 * src/itemtype — the item tables items draw on (item types, the text a type
 * adds to its items, item text templates): resolved records (resolve.ts) →
 * views → output, through the shared simple-record printers
 * (src/core/simple-record.ts). Items use these tables themselves
 * (src/item/); this prints each one on its own, for a host's preview.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export {
  simpleRecordToClipboard as itemTableToClipboard,
  simpleRecordToDiscordEmbed as itemTableToDiscordEmbed,
  simpleRecordToHtml as itemTableToHtml,
  simpleRecordToMarkdown as itemTableToMarkdown,
  simpleRecordToText as itemTableToText,
} from '../core/simple-record.ts';
