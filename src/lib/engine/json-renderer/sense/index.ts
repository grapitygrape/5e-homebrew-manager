// Generated copy, edits will be replaced.
/**
 * src/sense — senses: resolved records (resolve.ts) → SenseView → output,
 * through the shared simple-record printers (src/core/simple-record.ts).
 * Built to match upstream's sense hover; scripts/sense-parity.ts checks it.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export * from './embed.ts';
export {
  simpleRecordToClipboard as senseToClipboard,
  simpleRecordToDiscordEmbed as senseToDiscordEmbed,
  simpleRecordToHtml as senseToHtml,
  simpleRecordToMarkdown as senseToMarkdown,
  simpleRecordToText as senseToText,
} from '../core/simple-record.ts';
