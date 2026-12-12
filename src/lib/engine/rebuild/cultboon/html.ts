// Generated copy of 5etools-rebuild src/cultboon/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/html.ts — a cult or boon as HTML, in our own
 * markup.
 *
 * `cultboon cultboon-card` is the card layout; a list view
 * would be `cultboon cultboon-row` and share every inner
 * class. `data-prop` says which of the two it is.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toCultBoonDoc } from './doc.ts';
import type { CultBoonView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The text alone. */
export function cultBoonBodyHtml(view: CultBoonView, opts: RenderOptions = {}) {
  return htmlBlocks(
    toCultBoonDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function cultBoonToHtml(
  view: CultBoonView,
  opts: RenderOptions = {},
): string {
  const doc = toCultBoonDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const body = doc.body.length
    ? `<section class="cultboon-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="cultboon-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="cultboon cultboon-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-prop', doc.prop),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="cultboon-header">`,
    `<${h} class="cultboon-name">${name}</${h}>`,
    `</header>`,
    body,
    `<footer class="cultboon-footer">`,
    notes,
    `<p class="cultboon-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
