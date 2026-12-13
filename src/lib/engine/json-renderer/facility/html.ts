// Generated copy, edits will be replaced.
/**
 * src/facility/html.ts — a facility as HTML, in our own markup.
 *
 * `facility facility-card` is the card layout; a list view would be
 * `facility facility-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toFacilityDoc } from './doc.ts';
import type { FacilityView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The facility's text alone. */
export function facilityBodyHtml(view: FacilityView, opts: RenderOptions = {}) {
  return htmlBlocks(
    toFacilityDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function facilityToHtml(
  view: FacilityView,
  opts: RenderOptions = {},
): string {
  const doc = toFacilityDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const levelLine = doc.level
    ? `<p class="facility-level"><i>${escapeHtml(doc.level)}</i></p>`
    : '';
  const body = doc.body.length
    ? `<section class="facility-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const sourceNotes = doc.sourceNotes.length
    ? `<p class="facility-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="facility facility-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="facility-header">`,
    `<${h} class="facility-name">${name}</${h}>`,
    levelLine,
    `</header>`,
    body,
    `<footer class="facility-footer">`,
    sourceNotes,
    `<p class="facility-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
