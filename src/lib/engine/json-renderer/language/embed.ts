// Generated copy, edits will be replaced.
/**
 * src/language/embed.ts — a language inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { attributeBlock, toLanguageDoc } from './doc.ts';
import {
  toLanguageView,
  type LanguageData,
  type LanguageStyle,
  type LanguageView,
} from './view.ts';

/** Renderer.language's compact view: the type line, the attribute lines,
 * the text. */
export function languageToBlocks(view: LanguageView): Block[] {
  const doc = toLanguageDoc(view);
  return [
    ...(doc.type.length ? [lineBlock(doc.type, true)] : []),
    ...doc.attributes.map(attributeBlock),
    ...doc.body,
  ];
}

export const languageEmbed = (
  languages: Iterable<LanguageData>,
  opts: { style: LanguageStyle },
): EmbedResolver =>
  pageEmbed(['language'], languages, (l) =>
    languageToBlocks(toLanguageView(l, opts)),
  );
