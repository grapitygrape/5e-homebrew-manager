// Generated copy of 5etools-rebuild src/object/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/markdown.ts — an object as Markdown, for Obsidian or Discord.
 * Laid out like the page: name, size line, the attribute lines, the text,
 * then the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toObjectDoc, type ObjectDoc } from './doc.ts';
import type { ObjectView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function objectToMarkdown(view: ObjectView, o: MarkdownOptions): string {
  const doc = toObjectDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the object, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, `*${inline(doc.size)}*`].join('\n'),
    doc.attributes
      .map((a) => `**${text(a.label)}:** ${inline(a.value)}`)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: ObjectDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    `size: ${q(inlineText(doc.size))}`,
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
