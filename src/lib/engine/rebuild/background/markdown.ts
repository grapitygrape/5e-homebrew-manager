// Generated copy of 5etools-rebuild src/background/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/markdown.ts — a background as Markdown, for Obsidian or
 * Discord. Laid out like the backgrounds page: name, prerequisite, the
 * text, then the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toBackgroundDoc, type BackgroundDoc } from './doc.ts';
import type { BackgroundView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function backgroundToMarkdown(
  view: BackgroundView,
  o: MarkdownOptions,
): string {
  const doc = toBackgroundDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);

  // The note is the background, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.prerequisite.length ? `*${inline(doc.prerequisite)}*` : '']
      .filter(Boolean)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: BackgroundDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.prerequisiteSummary.length
      ? `prerequisite: ${q(inlineText(doc.prerequisiteSummary))}`
      : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
