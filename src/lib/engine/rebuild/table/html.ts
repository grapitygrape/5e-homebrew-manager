// Generated copy of 5etools-rebuild src/table/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/html.ts — a table as HTML, in our own markup.
 *
 * `tablerecord tablerecord-card` is the card layout; a list view would be
 * `tablerecord tablerecord-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toTableDoc } from './doc.ts';
import type { TableView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The table's text alone. */
export function tableBodyHtml(view: TableView, opts: RenderOptions = {}) {
  return htmlBlocks(toTableDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function tableToHtml(view: TableView, opts: RenderOptions = {}): string {
  const doc = toTableDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const body = doc.body.length
    ? `<section class="tablerecord-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.notes
    .map((n) => `<p class="tablerecord-note">${inline(n)}</p>`)
    .join('');
  const sourceNotes = doc.sourceNotes.length
    ? `<p class="tablerecord-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="tablerecord tablerecord-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-prop', doc.prop),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="tablerecord-header">`,
    `<${h} class="tablerecord-name">${name}</${h}>`,
    `</header>`,
    body,
    notes,
    `<footer class="tablerecord-footer">`,
    sourceNotes,
    `<p class="tablerecord-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
