// Generated copy of 5etools-rebuild src/class/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/markdown.ts — a class or subclass as Markdown, for Obsidian or
 * Discord.
 *
 * Laid out like the class page: name, the italic subtitle, each sidebar
 * part under its title, the class table (lines per level in Discord), the
 * features, then the source.
 */
import type { Block, Inline } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import {
  toClassDoc,
  toSubclassDoc,
  type ClassDoc,
  type SubclassDoc,
} from './doc.ts';
import type { ClassView, SubclassView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

function title(doc: ClassDoc | SubclassDoc, o: MarkdownOptions) {
  const level = o.headingLevel ?? 2;
  // The note is the class, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${mdInline(doc.self.children, o)}](${mdUrl(href)})`
    : mdInline(doc.self.children, o);
  return o.flavor === 'discord'
    ? `**${name}**`
    : `${'#'.repeat(level)} ${name}`;
}

const section = (heading: string, blocks: Block[]): Block => ({
  kind: 'section',
  variant: 'entries',
  titleStyle: 'heading',
  title: [{ kind: 'text', text: heading }],
  children: blocks,
});

const sourceFoot = (
  notes: Inline[][],
  sourceLine: string,
  o: MarkdownOptions,
) =>
  [
    notes.length ? `${notes.map((n) => mdInline(n, o)).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: sourceLine }], o)}*`,
  ].filter(Boolean);

export function classToMarkdown(view: ClassView, o: MarkdownOptions): string {
  const doc = toClassDoc(view);
  const level = o.headingLevel ?? 2;
  const em = (n: Inline[]) => (n.length ? `*${mdInline(n, o)}*` : '');
  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? classFrontmatter(doc) : '',
    [title(doc, o), em(doc.nameSub), em(doc.authors)]
      .filter(Boolean)
      .join('\n'),
    mdBlocks(
      doc.sidebar.map((s) => section(s.title, s.blocks)),
      o,
      level + 1,
    ),
    mdBlocks([doc.table], o, level + 1),
    mdBlocks(doc.body, o, level + 1),
    ...sourceFoot(doc.sourceNotes, doc.sourceLine, o),
  ];
  return parts.filter(Boolean).join('\n\n');
}

export function subclassToMarkdown(
  view: SubclassView,
  o: MarkdownOptions,
): string {
  const doc = toSubclassDoc(view);
  const level = o.headingLevel ?? 2;
  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? subclassFrontmatter(doc) : '',
    [
      title(doc, o),
      `*${mdInline([{ kind: 'text', text: `${doc.className} subclass` }], o)}*`,
    ].join('\n'),
    doc.table ? mdBlocks([doc.table], o, level + 1) : '',
    mdBlocks(doc.body, o, level + 1),
    ...sourceFoot(doc.sourceNotes, doc.sourceLine, o),
  ];
  return parts.filter(Boolean).join('\n\n');
}

const q = (s: string) => JSON.stringify(s);

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function classFrontmatter(doc: ClassDoc): string {
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.facts.edition ? `edition: ${q(doc.facts.edition)}` : '',
    doc.facts.hitDie ? `hitDie: ${q(doc.facts.hitDie)}` : '',
    doc.facts.isSidekick ? 'sidekick: true' : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}

function subclassFrontmatter(doc: SubclassDoc): string {
  const lines = [
    `name: ${q(doc.name)}`,
    `shortName: ${q(doc.shortName)}`,
    `source: ${q(doc.source)}`,
    `class: ${q(doc.className)}`,
    `classSource: ${q(doc.classSource)}`,
    doc.facts.edition ? `edition: ${q(doc.facts.edition)}` : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
