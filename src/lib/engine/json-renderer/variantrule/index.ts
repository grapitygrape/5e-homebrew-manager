// Generated copy, edits will be replaced.
/**
 * src/variantrule — variant and optional rules: resolved records
 * (resolve.ts) → VariantRuleView → output, through the shared
 * simple-record printers (src/core/simple-record.ts). Built to match
 * upstream's Variant Rules page; scripts/variantrule-parity.ts checks it.
 * Inside other records' text a rule embeds as its entries
 * (src/embeds/index.ts).
 */
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import type { VariantRuleView } from './view.ts';

export * from './resolve.ts';
export * from './view.ts';
export * from './coverage.ts';
export {
  simpleRecordToClipboard as variantRuleToClipboard,
  simpleRecordToDiscordEmbed as variantRuleToDiscordEmbed,
  simpleRecordToHtml as variantRuleToHtml,
  simpleRecordToMarkdown as variantRuleToMarkdown,
  simpleRecordToText as variantRuleToText,
} from '../core/simple-record.ts';

/** Renderer.variantrule.getCompactRenderedString without its name row. */
export const variantRuleToBlocks = (view: VariantRuleView) =>
  simpleRecordToBlocks(view);
