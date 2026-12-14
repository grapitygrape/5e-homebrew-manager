// Generated copy, edits will be replaced.
/**
 * src/citation — citations, the notes a homebrew file's `{@cite}` tags
 * open: resolved records (resolve.ts) → CitationView → output, through the
 * shared simple-record printers (src/core/simple-record.ts).
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export {
  simpleRecordToClipboard as citationToClipboard,
  simpleRecordToDiscordEmbed as citationToDiscordEmbed,
  simpleRecordToHtml as citationToHtml,
  simpleRecordToMarkdown as citationToMarkdown,
  simpleRecordToText as citationToText,
} from '../core/simple-record.ts';
