// Generated copy of 5etools-rebuild src/deity/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/html.ts — a deity as HTML, in our own markup.
 *
 * `deity deity-card` is the card layout; a list view would be
 * `deity deity-row` and share every inner class. Older printings follow
 * the text, each a `deity-previous` section.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toDeityDoc, type DeityBodyDoc } from './doc.ts';
import type { DeityView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The deity's text alone. */
export function deityBodyHtml(view: DeityView, opts: RenderOptions = {}) {
  return htmlBlocks(toDeityDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function deityToHtml(view: DeityView, opts: RenderOptions = {}): string {
  const doc = toDeityDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
  const title = doc.title.length
    ? `<span class="deity-title">, ${inline(doc.title)}</span>`
    : '';

  const parts = (b: DeityBodyDoc) =>
    [
      b.attributes.length
        ? `<div class="deity-attributes">${b.attributes.map((a) => `<p>${inline(a)}</p>`).join('')}</div>`
        : '',
      b.symbol.length
        ? `<div class="deity-symbol">${htmlBlocks(b.symbol, opts, level + 1)}</div>`
        : '',
      b.body.length
        ? `<section class="deity-body">${htmlBlocks(b.body, opts, level + 1)}</section>`
        : '',
    ].join('');
  const previous = doc.previousVersions
    .map(
      (p) =>
        `<section class="deity-previous"${attr('data-source', p.source)}><p class="deity-previous-note">${inline(p.note)}</p>${parts(p)}</section>`,
    )
    .join('');
  const notes = doc.sourceNotes.length
    ? `<p class="deity-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="deity deity-card"`,
    attr('data-name', doc.name),
    attr('data-pantheon', doc.pantheon),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    `>`,
    `<header class="deity-header">`,
    `<${h} class="deity-name">${name}${title}</${h}>`,
    `</header>`,
    parts(doc),
    `<footer class="deity-footer">`,
    notes,
    `<p class="deity-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    previous,
    `</article>`,
  ].join('');
}
