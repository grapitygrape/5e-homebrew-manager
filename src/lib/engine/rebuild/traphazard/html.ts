// Generated copy of 5etools-rebuild src/traphazard/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/html.ts — a trap or hazard as HTML, in our own
 * markup.
 *
 * `traphazard traphazard-card` is the card layout; a list view
 * would be `traphazard traphazard-row` and share every inner
 * class. `data-prop` says which of the two it is.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toTrapHazardDoc } from './doc.ts';
import type { TrapHazardView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The text alone. */
export function trapHazardBodyHtml(
  view: TrapHazardView,
  opts: RenderOptions = {},
) {
  return htmlBlocks(
    toTrapHazardDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function trapHazardToHtml(
  view: TrapHazardView,
  opts: RenderOptions = {},
): string {
  const doc = toTrapHazardDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const type = doc.type.length
    ? `<p class="traphazard-type"><i>${inline(doc.type)}</i></p>`
    : '';
  const body = doc.body.length
    ? `<section class="traphazard-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="traphazard-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="traphazard traphazard-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-prop', doc.prop),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="traphazard-header">`,
    `<${h} class="traphazard-name">${name}</${h}>`,
    type,
    `</header>`,
    body,
    `<footer class="traphazard-footer">`,
    notes,
    `<p class="traphazard-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
