// Generated copy of 5etools-rebuild src/feat/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/html.ts — a feat as HTML, in our own markup.
 *
 * `feat feat-card` is the card layout; a list view would be `feat feat-row`
 * and share every inner class. The facts other sites might style by
 * (category, repeatable, version) are data attributes.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toFeatDoc } from './doc.ts';
import type { FeatView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The feat's text alone. */
export function featBodyHtml(view: FeatView, opts: RenderOptions = {}) {
  return htmlBlocks(toFeatDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function featToHtml(view: FeatView, opts: RenderOptions = {}): string {
  const doc = toFeatDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const prerequisite = doc.prerequisite.length
    ? `<p class="feat-prerequisite"><i>${inline(doc.prerequisite)}</i></p>`
    : '';
  const repeatable = doc.repeatableLine.length
    ? `<p class="feat-repeatable">${inline(doc.repeatableLine)}</p>`
    : '';
  const body = doc.body.length
    ? `<section class="feat-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="feat-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="feat feat-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-category', doc.category),
    attr('data-style', doc.style),
    doc.repeatable ? ' data-repeatable' : '',
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="feat-header">`,
    `<${h} class="feat-name">${name}</${h}>`,
    prerequisite,
    repeatable,
    `</header>`,
    body,
    `<footer class="feat-footer">`,
    notes,
    `<p class="feat-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
