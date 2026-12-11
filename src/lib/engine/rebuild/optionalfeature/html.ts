// Generated copy of 5etools-rebuild src/optionalfeature/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/html.ts — an optional feature as HTML, in our own markup.
 *
 * `optionalfeature optionalfeature-card` is the card layout; a list view would be
 * `optionalfeature optionalfeature-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toOptionalfeatureDoc } from './doc.ts';
import type { OptionalfeatureView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The optional feature's text alone. */
export function optionalfeatureBodyHtml(
  view: OptionalfeatureView,
  opts: RenderOptions = {},
) {
  return htmlBlocks(
    toOptionalfeatureDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function optionalfeatureToHtml(
  view: OptionalfeatureView,
  opts: RenderOptions = {},
): string {
  const doc = toOptionalfeatureDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  // The page sets the prerequisite in italics in the 2024 style only.
  const pre = inline(doc.prerequisite);
  const prerequisite = doc.prerequisite.length
    ? `<p class="optionalfeature-prerequisite">${doc.style === 'one' ? `<i>${pre}</i>` : pre}</p>`
    : '';
  const cost = doc.cost.length
    ? `<p class="optionalfeature-cost">${inline(doc.cost)}</p>`
    : '';
  const body = doc.body.length
    ? `<section class="optionalfeature-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const previously = doc.previouslyPrinted.length
    ? `<p class="optionalfeature-previous">${inline(doc.previouslyPrinted)}</p>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="optionalfeature-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="optionalfeature optionalfeature-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr('data-type', doc.type),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="optionalfeature-header">`,
    `<${h} class="optionalfeature-name">${name}</${h}>`,
    `<p class="optionalfeature-type">${escapeHtml(doc.type)}</p>`,
    prerequisite,
    cost,
    `</header>`,
    body,
    `<footer class="optionalfeature-footer">`,
    previously,
    notes,
    `<p class="optionalfeature-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
