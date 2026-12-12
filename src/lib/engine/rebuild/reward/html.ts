// Generated copy of 5etools-rebuild src/reward/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/html.ts — a reward as HTML, in our own markup.
 *
 * `reward reward-card` is the card layout; a list view would be
 * `reward reward-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toRewardDoc } from './doc.ts';
import type { RewardView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The reward's text alone. */
export function rewardBodyHtml(view: RewardView, opts: RenderOptions = {}) {
  return htmlBlocks(toRewardDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function rewardToHtml(
  view: RewardView,
  opts: RenderOptions = {},
): string {
  const doc = toRewardDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const type = doc.type
    ? `<p class="reward-type"><i>${escapeHtml(doc.type)}</i></p>`
    : '';
  const body = doc.body.length
    ? `<section class="reward-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.notes
    .map((n) => `<p class="reward-note">${inline(n)}</p>`)
    .join('');
  const sourceNotes = doc.sourceNotes.length
    ? `<p class="reward-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="reward reward-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="reward-header">`,
    `<${h} class="reward-name">${name}</${h}>`,
    type,
    `</header>`,
    body,
    notes,
    `<footer class="reward-footer">`,
    sourceNotes,
    `<p class="reward-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
