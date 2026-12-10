// Generated copy of 5etools-rebuild src/spell/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/markdown.ts — a spell as Markdown, for Obsidian or Discord.
 *
 * Laid out like upstream's own Markdown export (RendererMarkdown.spell):
 * name, italic level line, the header as a list, the body, then who gets it
 * and the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  type MarkdownOptions,
  mdUrl,
} from '../core/print/markdown.ts';
import { toSpellDoc, type SpellDoc } from './doc.ts';
import type { SpellView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function spellToMarkdown(view: SpellView, o: MarkdownOptions): string {
  const doc = toSpellDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);

  // The note is the spell, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.levelSchool.length ? `*${inline(doc.levelSchool)}*` : '']
      .filter(Boolean)
      .join('\n'),
    doc.meta.map((m) => `- **${m.label}:** ${inline(m.value)}`).join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sources
      .map((l) => `**${l.label}:** ${l.refs.map(inline).join(', ')}`)
      .join('\n\n'),
    doc.sourcesNote.length ? inline(doc.sourcesNote) : '',
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: SpellDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const classes =
    doc.sources
      .find((l) => l.label === 'Classes')
      ?.refs.map((r) => inlineText(r)) ?? [];
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.level != null ? `level: ${doc.level}` : '',
    doc.school ? `school: ${q(doc.school)}` : '',
    classes.length
      ? `classes:\n${classes.map((c) => `  - ${q(c)}`).join('\n')}`
      : '',
    `concentration: ${doc.concentration}`,
    `ritual: ${doc.ritual}`,
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
