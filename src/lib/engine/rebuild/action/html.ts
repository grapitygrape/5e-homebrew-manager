// Generated copy of 5etools-rebuild src/action/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/html.ts — an action as HTML, in our own markup.
 *
 * `action action-card` is the card layout; a list view would be
 * `action action-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toActionDoc } from './doc.ts';
import type { ActionView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The action's text alone. */
export function actionBodyHtml(view: ActionView, opts: RenderOptions = {}) {
  return htmlBlocks(
    toActionDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function actionToHtml(
  view: ActionView,
  opts: RenderOptions = {},
): string {
  const doc = toActionDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const time = doc.time
    ? `<p class="action-time">${escapeHtml(doc.time)}</p>`
    : '';
  const body = doc.body.length
    ? `<section class="action-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.notes
    .map((n) => `<p class="action-note">${inline(n)}</p>`)
    .join('');
  const sourceNotes = doc.sourceNotes.length
    ? `<p class="action-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="action action-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="action-header">`,
    `<${h} class="action-name">${name}</${h}>`,
    time,
    `</header>`,
    body,
    notes,
    `<footer class="action-footer">`,
    sourceNotes,
    `<p class="action-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
