// Generated copy of 5etools-rebuild src/conditiondisease/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/html.ts — a condition, disease or status as HTML, in
 * our own markup.
 *
 * `conditiondisease conditiondisease-card` is the card layout; a list view
 * would be `conditiondisease conditiondisease-row` and share every inner
 * class. `data-prop` says which of the three it is.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toConditionDiseaseDoc } from './doc.ts';
import type { ConditionDiseaseView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The text alone. */
export function conditionDiseaseBodyHtml(
  view: ConditionDiseaseView,
  opts: RenderOptions = {},
) {
  return htmlBlocks(
    toConditionDiseaseDoc(view).body,
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

export function conditionDiseaseToHtml(
  view: ConditionDiseaseView,
  opts: RenderOptions = {},
): string {
  const doc = toConditionDiseaseDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const type = doc.type.length
    ? `<p class="conditiondisease-type"><i>${inline(doc.type)}</i></p>`
    : '';
  const body = doc.body.length
    ? `<section class="conditiondisease-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="conditiondisease-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="conditiondisease conditiondisease-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-prop', doc.prop),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="conditiondisease-header">`,
    `<${h} class="conditiondisease-name">${name}</${h}>`,
    type,
    `</header>`,
    body,
    `<footer class="conditiondisease-footer">`,
    notes,
    `<p class="conditiondisease-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
