// Generated copy, edits will be replaced.
/**
 * src/skill — skills: resolved records (resolve.ts) → SkillView → output,
 * through the shared simple-record printers (src/core/simple-record.ts).
 * Built to match upstream's skill hover; scripts/skill-parity.ts checks it.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export * from './embed.ts';
export {
  simpleRecordToClipboard as skillToClipboard,
  simpleRecordToDiscordEmbed as skillToDiscordEmbed,
  simpleRecordToHtml as skillToHtml,
  simpleRecordToMarkdown as skillToMarkdown,
  simpleRecordToText as skillToText,
} from '../core/simple-record.ts';
