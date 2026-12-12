// Generated copy of 5etools-rebuild src/object/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/html.ts — an object as HTML, in our own markup.
 *
 * `object object-card` is the card layout; a list view would be
 * `object object-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toObjectDoc } from './doc.ts';
import type { ObjectView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The object's text alone. */
export function objectBodyHtml(view: ObjectView, opts: RenderOptions = {}) {
  return htmlBlocks(toObjectDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function objectToHtml(view: ObjectView, opts: RenderOptions = {}): string {
  const doc = toObjectDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const attributes = doc.attributes.length
    ? `<div class="object-attributes">${doc.attributes
        .map(
          (a) =>
            `<p${attr('data-key', a.key)}><strong>${escapeHtml(a.label)}:</strong> ${inline(a.value)}</p>`,
        )
        .join('')}</div>`
    : '';
  const body = doc.body.length
    ? `<section class="object-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="object-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="object object-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="object-header">`,
    `<${h} class="object-name">${name}</${h}>`,
    `<p class="object-size"><i>${inline(doc.size)}</i></p>`,
    `</header>`,
    attributes,
    body,
    `<footer class="object-footer">`,
    notes,
    `<p class="object-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
