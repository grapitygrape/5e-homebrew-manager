// Generated copy of 5etools-rebuild src/deity/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/markdown.ts — a deity as Markdown, for Obsidian or Discord.
 * Laid out like the page: name and title, the attribute lines, the symbol,
 * the text, the source, then each older printing.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { deityFullName, toDeityDoc, type DeityBodyDoc, type DeityDoc } from './doc.ts';
import type { DeityView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function deityToMarkdown(view: DeityView, o: MarkdownOptions): string {
  const doc = toDeityDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the deity, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const full = doc.title.length ? `${name}, ${inline(doc.title)}` : name;
  const title =
    o.flavor === 'discord' ? `**${full}**` : `${'#'.repeat(level)} ${full}`;

  const parts = (b: DeityBodyDoc) => [
    b.attributes.map(inline).join('\n'),
    mdBlocks(b.symbol, o, level + 1),
    mdBlocks(b.body, o, level + 1),
  ];
  const out = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    title,
    ...parts(doc),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
    ...doc.previousVersions.flatMap((p) => [
      '---',
      `*${inline(p.note)}*`,
      ...parts(p),
    ]),
  ];
  return out.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: DeityDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.pantheon ? `pantheon: ${q(doc.pantheon)}` : '',
    doc.title.length ? `title: ${q(inlineText(doc.title))}` : '',
    `aliases: [${q(inlineText(deityFullName(doc)))}]`,
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
