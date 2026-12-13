// Generated copy, edits will be replaced.
/**
 * src/deck/markdown.ts — a deck, or a card, as Markdown, for Obsidian or
 * Discord. A deck is laid out like the page: name, text, then "Cards",
 * each card's face (when images resolve: `imageHref`) and its text.
 */
import type { Block } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from '../core/print/markdown.ts';
import type { RecordDoc } from '../core/record.ts';
import { toCardDoc, toDeckDoc } from './doc.ts';
import { cardToBlocks } from './embed.ts';
import type { CardView, DeckView } from './view.ts';

export type { MarkdownOptions } from '../core/print/markdown.ts';

function page(
  doc: RecordDoc & { sourceNotes: Parameters<typeof mdInline>[0][] },
  body: string[],
  o: MarkdownOptions,
): string {
  const level = o.headingLevel ?? 2;
  const inline = (n: Parameters<typeof mdInline>[0]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);
  // The note is the record, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  const title =
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`;
  const fm =
    o.frontmatter && o.flavor === 'obsidian'
      ? `---\nname: ${JSON.stringify(doc.name)}\nsource: ${JSON.stringify(doc.source)}\n---`
      : '';
  return [
    fm,
    title,
    ...body,
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function deckToMarkdown(view: DeckView, o: MarkdownOptions): string {
  const doc = toDeckDoc(view);
  const level = o.headingLevel ?? 2;
  const blocks = (b: Block[], l = level + 1) => mdBlocks(b, o, l);
  const heading =
    o.flavor === 'discord' ? '**Cards**' : `${'#'.repeat(level + 1)} Cards`;
  const cards = doc.cards.map(({ card, text }) =>
    [blocks(card.face), blocks(text, level + 2)].filter(Boolean).join('\n\n'),
  );
  return page(
    doc,
    [blocks(doc.body), cards.length ? [heading, ...cards].join('\n\n') : ''],
    o,
  );
}

export function cardToMarkdown(view: CardView, o: MarkdownOptions): string {
  return page(
    toCardDoc(view),
    [mdBlocks(cardToBlocks(view), o, (o.headingLevel ?? 2) + 1)],
    o,
  );
}
