// Generated copy of 5etools-rebuild src/action/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/markdown.ts — an action as Markdown, for Obsidian or Discord.
 * Laid out like the page: name, time, the text, the notes, then the source.
 */
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toActionDoc, type ActionDoc } from './doc.ts';
import type { ActionView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function actionToMarkdown(view: ActionView, o: MarkdownOptions): string {
  const doc = toActionDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the action, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.time ? `*${text(doc.time)}*` : ''].filter(Boolean).join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.notes.map(inline).join('\n\n'),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: ActionDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.time ? `time: ${q(doc.time)}` : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
