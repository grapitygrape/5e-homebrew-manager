// Generated copy, edits will be replaced.
/**
 * src/deck/html.ts — a deck, or a card, as HTML, in our own markup.
 *
 * `deck deck-card` is a deck's card layout: its text, then "Cards", a row
 * per card (`deck-cards-row`: the face, `deck-cards-face`, beside the
 * text, `deck-cards-text`), as upstream's page lists them. `deck-cards`
 * can be switched to a grid by the host. A lone card is `deck-card
 * deck-card--card` (the face, then the text).
 */
import type { Block, Inline, RenderOptions } from '../core/doc.ts';
import type { RecordDoc } from '../core/record.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toCardDoc, toDeckDoc } from './doc.ts';
import { cardToBlocks } from './embed.ts';
import type { CardView, DeckView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The article around a deck or card: header, body, footer. */
function article(
  doc: RecordDoc & { style: string; sourceNotes: Inline[][] },
  cls: string,
  bodyHtml: string,
  opts: RenderOptions,
  extra = '',
): string {
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
  const notes = doc.sourceNotes.length
    ? `<p class="deck-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';
  return [
    `<article class="${cls}"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    extra,
    `>`,
    `<header class="deck-header"><${h} class="deck-name">${name}</${h}></header>`,
    bodyHtml,
    `<footer class="deck-footer">`,
    notes,
    `<p class="deck-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}

export function deckToHtml(view: DeckView, opts: RenderOptions = {}): string {
  const doc = toDeckDoc(view);
  const level = opts.headingLevel ?? 2;
  const blocks = (b: Block[], l = level + 1) => htmlBlocks(b, opts, l);
  const body = doc.body.length
    ? `<section class="deck-body">${blocks(doc.body)}</section>`
    : '';
  const rows = doc.cards
    .map(
      ({ card, text }) =>
        `<div class="deck-cards-row"${attr('data-name', card.name)}>` +
        `<div class="deck-cards-face">${blocks(card.face)}</div>` +
        `<div class="deck-cards-text">${blocks(text, level + 2)}</div>` +
        `</div>`,
    )
    .join('');
  const cards = rows
    ? `<section class="deck-cards"><h${level + 1} class="deck-cards-title">Cards</h${level + 1}>${rows}</section>`
    : '';
  return article(
    doc,
    'deck deck-card',
    body + cards,
    opts,
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
  );
}

export function cardToHtml(view: CardView, opts: RenderOptions = {}): string {
  const doc = toCardDoc(view);
  const level = opts.headingLevel ?? 2;
  const body = `<section class="deck-body">${htmlBlocks(cardToBlocks(view), opts, level + 1)}</section>`;
  return article(
    doc,
    'deck deck-card deck-card--card',
    body,
    opts,
    attr('data-set', doc.set),
  );
}
