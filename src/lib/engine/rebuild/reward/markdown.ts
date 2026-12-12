// Generated copy of 5etools-rebuild src/reward/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/markdown.ts — a reward as Markdown, for Obsidian or Discord.
 * Laid out like the page: name, type, the text, the notes, then the source.
 */
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import { toRewardDoc, type RewardDoc } from './doc.ts';
import type { RewardView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function rewardToMarkdown(view: RewardView, o: MarkdownOptions): string {
  const doc = toRewardDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);

  // The note is the reward, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, doc.type ? `*${text(doc.type)}*` : ''].filter(Boolean).join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.notes.map(inline).join('\n\n'),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: RewardDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    doc.type ? `type: ${q(doc.type)}` : '',
    doc.versionOf
      ? `versionOf: ${q(`${doc.versionOf.name}|${doc.versionOf.source}`)}`
      : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
