// Generated copy, edits will be replaced.
/**
 * src/itemproperty — item properties: resolved records (resolve.ts) →
 * ItemPropertyView → output, through the shared simple-record printers
 * (src/core/simple-record.ts). Built to match upstream's item property
 * hover; scripts/itemproperty-parity.ts checks it. Items print their
 * properties themselves (src/item/format.ts).
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export * from './embed.ts';
export {
  simpleRecordToClipboard as itemPropertyToClipboard,
  simpleRecordToDiscordEmbed as itemPropertyToDiscordEmbed,
  simpleRecordToHtml as itemPropertyToHtml,
  simpleRecordToMarkdown as itemPropertyToMarkdown,
  simpleRecordToText as itemPropertyToText,
} from '../core/simple-record.ts';
