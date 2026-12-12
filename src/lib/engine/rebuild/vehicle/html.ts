// Generated copy of 5etools-rebuild src/vehicle/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/html.ts — a vehicle as HTML, in our own markup. Creature and
 * object vehicles print as creature and object cards.
 *
 * `vehicle vehicle-card` is the card layout; a list view would be
 * `vehicle vehicle-row` and share every inner class.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { creatureToHtml } from '../creature/html.ts';
import { objectToHtml } from '../object/html.ts';
import { toVehicleDoc } from './doc.ts';
import type { VehicleView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

export function vehicleToHtml(
  view: VehicleView,
  opts: RenderOptions = {},
): string {
  if (view.kind === 'creature') return creatureToHtml(view.creature, opts);
  if (view.kind === 'object') return objectToHtml(view.object, opts);
  const doc = toVehicleDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  const lines =
    doc.lines.length || doc.note
      ? `<div class="vehicle-lines">${doc.lines
          .map(
            (l) =>
              `<p${attr('data-key', l.key)}><strong>${escapeHtml(l.label)}${l.colon ? ':' : ''}</strong> ${inline(l.value)}</p>`,
          )
          .join('')}${
          doc.note
            ? `<p class="vehicle-note"${attr('title', doc.note.title)}>${inline(doc.note.value)}</p>`
            : ''
        }</div>`
      : '';
  const body = doc.body.length
    ? `<section class="vehicle-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="vehicle-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="vehicle vehicle-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-kind', doc.kind),
    attr('data-style', doc.style),
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="vehicle-header">`,
    `<${h} class="vehicle-name">${name}</${h}>`,
    doc.subtitle.length
      ? `<p class="vehicle-subtitle"><i>${inline(doc.subtitle)}</i></p>`
      : '',
    `</header>`,
    lines,
    body,
    `<footer class="vehicle-footer">`,
    notes,
    `<p class="vehicle-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
