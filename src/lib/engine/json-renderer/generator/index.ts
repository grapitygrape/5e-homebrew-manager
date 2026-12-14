// Generated copy, edits will be replaced.
/**
 * src/generator — encounter and name tables: resolved groups (resolve.ts) →
 * GeneratorView → output, through the shared simple-record printers
 * (src/core/simple-record.ts). Each table is built as upstream's
 * Encounter Generator and Names pages build it;
 * scripts/generator-parity.ts checks them.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export {
  simpleRecordToClipboard as generatorToClipboard,
  simpleRecordToDiscordEmbed as generatorToDiscordEmbed,
  simpleRecordToHtml as generatorToHtml,
  simpleRecordToMarkdown as generatorToMarkdown,
  simpleRecordToText as generatorToText,
} from '../core/simple-record.ts';
