// Generated copy of 5etools-rebuild src/item/markdown.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/markdown.ts — an item as Markdown, for Obsidian or Discord.
 *
 * Laid out like the item page: name, the italic type line (tier, subtype),
 * value and weight with the damage, property and mastery lines, the text,
 * then the source.
 */
import {
  mdBlocks,
  mdInline,
  type MarkdownOptions,
  mdUrl,
} from '../core/print/markdown.ts';
import { toItemDoc, type ItemDoc } from './doc.ts';
import type { ItemView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

export function itemToMarkdown(view: ItemView, o: MarkdownOptions): string {
  const doc = toItemDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const em = (n: Parameters<typeof mdInline>[0]) =>
    n.length ? `*${inline(n)}*` : '';

  // The note is the item, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;

  const parts = [
    o.frontmatter && o.flavor === 'obsidian' ? frontmatter(doc) : '',
    [title, em(doc.typeRarity), em(doc.tier), em(doc.subtype)]
      .filter(Boolean)
      .join('\n'),
    [doc.costWeight, doc.priceNote, ...doc.stats]
      .filter((l) => l.length)
      .map(inline)
      .join('\n'),
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${mdInline([{ kind: 'text', text: doc.sourceLine }], o)}*`,
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** YAML for Dataview and friends. Strings are JSON-quoted, which is valid YAML. */
function frontmatter(doc: ItemDoc): string {
  const q = (s: string) => JSON.stringify(s);
  const lines = [
    `name: ${q(doc.name)}`,
    `source: ${q(doc.source)}`,
    `kind: ${q(doc.kind)}`,
    doc.rarity ? `rarity: ${q(doc.rarity)}` : '',
    doc.attunement ? `attunement: ${q(doc.attunement)}` : '',
  ].filter(Boolean);
  return `---\n${lines.join('\n')}\n---`;
}
