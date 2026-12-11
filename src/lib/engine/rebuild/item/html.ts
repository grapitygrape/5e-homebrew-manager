// Generated copy of 5etools-rebuild src/item/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/html.ts — an item as HTML, in our own markup.
 *
 * `item item-card` is the card layout; a list view would be `item item-row`
 * and share every inner class. The facts other sites might style by (kind,
 * rarity, attunement) are data attributes.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toItemDoc } from './doc.ts';
import type { ItemView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The item's text: entries, additional entries, "Found On", "See also". */
export function itemBodyHtml(view: ItemView, opts: RenderOptions = {}) {
  return htmlBlocks(toItemDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function itemToHtml(view: ItemView, opts: RenderOptions = {}): string {
  const doc = toItemDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const line = (cls: string, nodes: Inline[]) =>
    nodes.length ? `<p class="${cls}">${inline(nodes)}</p>` : '';
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const stats = doc.stats.length
    ? `<div class="item-stats">${doc.stats.map((l) => `<div>${inline(l)}</div>`).join('')}</div>`
    : '';
  const body = doc.body.length
    ? `<section class="item-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="item-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="item item-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-kind', doc.kind),
    attr('data-rarity', doc.rarity),
    attr('data-style', doc.style),
    attr('data-attunement', doc.attunement),
    `>`,
    `<header class="item-header">`,
    `<${h} class="item-name">${name}</${h}>`,
    line('item-type', doc.typeRarity),
    line('item-tier', doc.tier),
    line('item-subtype', doc.subtype),
    `</header>`,
    line('item-cost', doc.costWeight),
    line('item-price-note', doc.priceNote),
    stats,
    body,
    `<footer class="item-footer">`,
    notes,
    `<p class="item-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
