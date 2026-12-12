// Generated copy of 5etools-rebuild src/conditiondisease/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease — the conditions and diseases renderer (the page's
 * three arrays: `condition`, `disease`, `status`): resolved records
 * (resolve.ts) → ConditionDiseaseView → output. Built to match upstream's
 * conditions and diseases page; scripts/conditiondisease-parity.ts checks
 * it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { conditionDiseaseBodyHtml, conditionDiseaseToHtml } from './html.ts';
export { conditionDiseaseToClipboard, conditionDiseaseToText } from './text.ts';
export {
  conditionDiseaseToMarkdown,
  type MarkdownOptions,
} from './markdown.ts';
export { conditionDiseaseToDiscordEmbed } from './discord.ts';
