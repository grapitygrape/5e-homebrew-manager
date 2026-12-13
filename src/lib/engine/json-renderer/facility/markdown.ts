// Generated copy, edits will be replaced.
/**
 * src/facility/markdown.ts — a facility as Markdown, for Obsidian or Discord.
 * Laid out like the page: name, level, the text, then the source.
 */
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toFacilityDoc, type FacilityDoc } from './doc.ts';
import type { FacilityView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function facilityToMarkdown(
  view: FacilityView,
  o: MarkdownOptions,
): string {
  const doc = toFacilityDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the facility, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.level ? `*${text(doc.level)}*` : ''].filter(Boolean).join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: FacilityDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.level ? `level: ${q(doc.level)}` : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
