// Generated copy of 5etools-rebuild src/charoption/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/html.ts — a character creation option as HTML, in
 * our own markup.
 *
 * `charoption charoption-card` is the card layout; a list view
 * would be `charoption charoption-row` and share every inner
 * class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toCharoptionDoc } from './doc.ts';
import type { CharoptionView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The text alone. */
export function charoptionBodyHtml(
  view: CharoptionView,
  opts: RenderOptions = {},
) {
  return htmlBlocks(
    toCharoptionDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function charoptionToHtml(
  view: CharoptionView,
  opts: RenderOptions = {},
): string {
  const doc = toCharoptionDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const body = doc.body.length
    ? `<section class="charoption-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="charoption-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="charoption charoption-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="charoption-header">`,
    `<${h} class="charoption-name">${name}</${h}>`,
    doc.prerequisite.length
      ? `<p class="charoption-prerequisite"><i>${inline(doc.prerequisite)}</i></p>`
      : '',
    `</header>`,
    body,
    `<footer class="charoption-footer">`,
    notes,
    `<p class="charoption-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
