// Generated copy of 5etools-rebuild src/feat/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/markdown.ts — a feat as Markdown, for Obsidian or Discord.
 *
 * Laid out like the feats page: name, the italic category and prerequisite
 * line, "Repeatable", the text, then the source.
 */
import {
  mdBlocks,
  mdInline,
  type MarkdownOptions,
  mdUrl,
} from '../core/print/markdown.ts';
import { inlineText } from '../core/doc.ts';
import { toFeatDoc, type FeatDoc } from './doc.ts';
import type { FeatView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function featToMarkdown(view: FeatView, o: MarkdownOptions): string {
  const doc = toFeatDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);

  // The note is the feat, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [
      title,
      doc.prerequisite.length ? `*${inline(doc.prerequisite)}*` : '',
      doc.repeatableLine.length ? inline(doc.repeatableLine) : '',
    ]
      .filter(Boolean)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: FeatDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.category ? `category: ${q(doc.categoryText)}` : '',
    doc.prerequisiteSummary.length
      ? `prerequisite: ${q(inlineText(doc.prerequisiteSummary))}`
      : '',
    doc.repeatable ? 'repeatable: true' : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
