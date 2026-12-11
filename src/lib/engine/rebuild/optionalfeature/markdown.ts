// Generated copy of 5etools-rebuild src/optionalfeature/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/markdown.ts — an optional feature as Markdown, for
 * Obsidian or Discord. Laid out like the page: name, type, prerequisite,
 * cost, the text, then the notes and source.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toOptionalfeatureDoc, type OptionalfeatureDoc } from './doc.ts';
import type { OptionalfeatureView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function optionalfeatureToMarkdown(
  view: OptionalfeatureView,
  o: MarkdownOptions,
): string {
  const doc = toOptionalfeatureDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the feature, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const pre = inline(doc.prerequisite);
  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [
      title,
      `*${text(doc.type)}*`,
      doc.prerequisite.length ? (doc.style === 'one' ? `*${pre}*` : pre) : '',
      doc.cost.length ? inline(doc.cost) : '',
    ]
      .filter(Boolean)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.previouslyPrinted.length ? inline(doc.previouslyPrinted) : '',
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: OptionalfeatureDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    `type: ${q(doc.type)}`,
    doc.prerequisiteSummary.length
      ? `prerequisite: ${q(inlineText(doc.prerequisiteSummary))}`
      : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
