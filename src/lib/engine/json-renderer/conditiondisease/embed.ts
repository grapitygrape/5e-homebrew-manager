// Generated copy, edits will be replaced.
/**
 * src/conditiondisease/embed.ts — a condition, disease or status inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toConditionDiseaseDoc } from './doc.ts';
import {
  toConditionDiseaseView,
  type ConditionDiseaseData,
  type ConditionDiseaseStyle,
  type ConditionDiseaseView,
} from './view.ts';

/** Renderer.conditionDisease's compact view: the type line in italics,
 * the text. */
export function conditionDiseaseToBlocks(view: ConditionDiseaseView): Block[] {
  const doc = toConditionDiseaseDoc(view);
  return [...(doc.type.length ? [lineBlock(doc.type, true)] : []), ...doc.body];
}

export const conditionDiseaseEmbed = (
  records: Iterable<ConditionDiseaseData>,
  opts: { style: ConditionDiseaseStyle },
): EmbedResolver =>
  pageEmbed(['condition', 'disease', 'status'], records, (c) =>
    conditionDiseaseToBlocks(toConditionDiseaseView(c, opts)),
  );
