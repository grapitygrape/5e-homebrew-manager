// Generated copy, edits will be replaced.
/**
 * src/optionalfeature/embed.ts — an optional feature inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { parseInline } from '../core/tags.ts';
import { toOptionalfeatureDoc } from './doc.ts';
import {
  toOptionalfeatureView,
  type OptionalfeatureData,
  type OptionalfeatureView,
  type OptionalfeatureViewOptions,
} from './view.ts';

/** Renderer.optionalfeature's compact view: the prerequisite, the cost,
 * the text, the earlier-version note, then "Type: …" as a note (where the
 * page puts the type under the name). */
export function optionalfeatureToBlocks(view: OptionalfeatureView): Block[] {
  const doc = toOptionalfeatureDoc(view);
  return [
    ...(doc.prerequisite.length ? [lineBlock(doc.prerequisite, true)] : []),
    ...(doc.cost.length ? [lineBlock(doc.cost)] : []),
    ...doc.body,
    ...(doc.previouslyPrinted.length ? [lineBlock(doc.previouslyPrinted)] : []),
    // Always, as upstream: "Type:" alone for an empty `featureType`.
    lineBlock(parseInline(`{@note ${`Type: ${view.typeAsWritten}`.trim()}}`)),
  ];
}

export const optionalfeatureEmbed = (
  features: Iterable<OptionalfeatureData>,
  opts: OptionalfeatureViewOptions,
): EmbedResolver =>
  pageEmbed(['optfeature'], features, (o) =>
    optionalfeatureToBlocks(toOptionalfeatureView(o, opts)),
  );
