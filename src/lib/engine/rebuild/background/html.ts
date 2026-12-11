// Generated copy of 5etools-rebuild src/background/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/html.ts — a background as HTML, in our own markup.
 *
 * `background background-card` is the card layout; a list view would be
 * `background background-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toBackgroundDoc } from './doc.ts';
import type { BackgroundView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The background's text alone. */
export function backgroundBodyHtml(
  view: BackgroundView,
  opts: RenderOptions = {},
) {
  return htmlBlocks(
    toBackgroundDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function backgroundToHtml(
  view: BackgroundView,
  opts: RenderOptions = {},
): string {
  const doc = toBackgroundDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const prerequisite = doc.prerequisite.length
    ? `<p class="background-prerequisite"><i>${inline(doc.prerequisite)}</i></p>`
    : '';
  const body = doc.body.length
    ? `<section class="background-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="background-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="background background-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="background-header">`,
    `<${h} class="background-name">${name}</${h}>`,
    prerequisite,
    `</header>`,
    body,
    `<footer class="background-footer">`,
    notes,
    `<p class="background-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
