// Generated copy of 5etools-rebuild src/creature/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/markdown.ts — a creature as Markdown, for Obsidian or Discord.
 *
 * Laid out like the bestiary page: name, the italic size/type line, the
 * header lines, the ability scores (a table in Obsidian, one line in
 * Discord), the other lines, the sections, then the source.
 */
import {
  mdBlocks,
  mdInline,
  type MarkdownOptions,
  mdUrl,
} from '../core/print/markdown.ts';
import {
  docToBlocks,
  lineBlock,
  toCreatureDoc,
  type CreatureDoc,
} from './doc.ts';
import type { CreatureView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function creatureToMarkdown(
  view: CreatureView,
  o: MarkdownOptions,
): string {
  const doc = toCreatureDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);

  // The note is the creature, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;
  const lines = (list: CreatureDoc['head']) =>
    list.map((l) => mdBlocks([lineBlock(l)], o, level + 1)).join('\n');

  // Header and stat lines one per line; the rest as blocks.
  const blocks = docToBlocks(doc, {
    abilities: o.flavor === 'obsidian' ? 'table' : 'line',
  });
  const headCount = 1 + doc.head.length;
  const statsStart = blocks.length - doc.body.length - doc.stats.length;
  const middle = blocks.slice(headCount, statsStart);

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [
      title,
      doc.sizeTypeAlignment.length ? `*${inline(doc.sizeTypeAlignment)}*` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    lines(doc.head),
    mdBlocks(middle, o, level + 1),
    lines(doc.stats),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: CreatureDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.facts.cr ? `cr: ${q(doc.facts.cr)}` : '',
    doc.facts.type ? `type: ${q(doc.facts.type)}` : '',
    doc.facts.size.length ? `size: [${doc.facts.size.map(q).join(', ')}]` : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
