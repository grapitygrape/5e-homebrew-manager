// Generated copy of 5etools-rebuild src/language/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/html.ts — a language as HTML, in our own markup.
 *
 * `language language-card` is the card layout; a list view would be
 * `language language-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toLanguageDoc } from './doc.ts';
import type { LanguageView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The language's text alone. */
export function languageBodyHtml(view: LanguageView, opts: RenderOptions = {}) {
  return htmlBlocks(
    toLanguageDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function languageToHtml(
  view: LanguageView,
  opts: RenderOptions = {},
): string {
  const doc = toLanguageDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const type = doc.type.length
    ? `<p class="language-type"><i>${inline(doc.type)}</i></p>`
    : '';
  const attributes = doc.attributes.length
    ? `<div class="language-attributes">${doc.attributes
        .map(
          (a) =>
            `<p${attr('data-key', a.key)}><strong>${escapeHtml(a.label)}:</strong> ${inline(a.value)}</p>`,
        )
        .join('')}</div>`
    : '';
  const body = doc.body.length
    ? `<section class="language-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const sourceNotes = doc.sourceNotes.length
    ? `<p class="language-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="language language-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="language-header">`,
    `<${h} class="language-name">${name}</${h}>`,
    type,
    `</header>`,
    attributes,
    body,
    `<footer class="language-footer">`,
    sourceNotes,
    `<p class="language-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
