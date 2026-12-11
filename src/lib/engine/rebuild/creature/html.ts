// Generated copy of 5etools-rebuild src/creature/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/html.ts — a creature as HTML, in our own markup.
 *
 * `creature creature-card` is the card layout. Header lines are `<dl>`s, each
 * pair in its own `<div>`; the ability scores are a `<table
 * class="creature-abilities">`. The facts other sites might style by (CR,
 * type, size) are data attributes.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import {
  toCreatureDoc,
  type CreatureDoc,
  type CreatureDocLine,
} from './doc.ts';
import type { CreatureView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The text sections, variants and footer entries, as HTML. */
export function creatureBodyHtml(view: CreatureView, opts: RenderOptions = {}) {
  const doc = toCreatureDoc(view);
  return htmlBlocks(doc.body, opts, (opts.headingLevel ?? 2) + 1);
}

function abilitiesHtml(doc: CreatureDoc, inline: (n: Inline[]) => string) {
  if (!doc.abilities.length) return '';
  const one = doc.style === 'one';
  const row = (label: string, cells: (Inline[] | undefined)[]) =>
    `<tr>${one ? `<th scope="row">${label}</th>` : ''}${cells.map((c) => `<td>${inline(c ?? [])}</td>`).join('')}</tr>`;
  const head = `<thead><tr>${one ? '<td></td>' : ''}${doc.abilities
    .map((a) => `<th scope="col">${escapeHtml(a.abv)}</th>`)
    .join('')}</tr></thead>`;
  const rows = [
    row(
      'Score',
      doc.abilities.map((a) => a.score),
    ),
  ];
  if (one)
    rows.push(
      row(
        'Mod',
        doc.abilities.map((a) => a.mod),
      ),
      row(
        'Save',
        doc.abilities.map((a) => a.save),
      ),
    );
  return `<table class="creature-abilities">${head}<tbody>${rows.join('')}</tbody></table>`;
}

export function creatureToHtml(
  view: CreatureView,
  opts: RenderOptions = {},
): string {
  const doc = toCreatureDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const hs = `h${Math.min(6, level + 1)}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
  const pair = (l: CreatureDocLine) =>
    `<div data-key="${l.key}"><dt>${escapeHtml(l.label)}</dt><dd>${inline(l.value)}</dd></div>`;
  const dl = (cls: string, list: CreatureDocLine[]) =>
    list.length ? `<dl class="${cls}">${list.map(pair).join('')}</dl>` : '';
  const special = doc.abilitiesSpecial
    .map((s) => `<p class="creature-ability-special">${inline(s)}</p>`)
    .join('');
  const classic = doc.style === 'classic';

  const sections = doc.sections
    .map((s) => {
      const note = s.note.length
        ? ` <span class="creature-section-note">(${inline(s.note)})</span>`
        : '';
      const title = s.title.length
        ? `<${hs} class="creature-section-title">${inline(s.title)}${note}</${hs}>`
        : '<hr>';
      const intro = s.intro.length
        ? `<div class="creature-section-intro">${htmlBlocks(s.intro, opts, level + 2)}</div>`
        : '';
      return `<section class="creature-section" data-section="${s.key}">${title}${intro}${htmlBlocks(s.body, opts, level + 2)}</section>`;
    })
    .join('');
  const variants = doc.variants.length
    ? `<section class="creature-variants">${htmlBlocks(doc.variants, opts, level + 1)}</section>`
    : '';
  const footerText = doc.footer.length
    ? `<section class="creature-footer-text">${htmlBlocks(doc.footer, opts, level + 1)}</section>`
    : '';
  const extras = doc.extras
    .map(
      (l) =>
        `<p class="creature-extra" data-key="${l.key}"><strong>${escapeHtml(l.label)}</strong> ${inline(l.value)}</p>`,
    )
    .join('');
  const notes = doc.sourceNotes.length
    ? `<p class="creature-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="creature creature-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-cr', doc.facts.cr),
    attr('data-type', doc.facts.type),
    attr('data-size', doc.facts.size.join(' ')),
    attr('data-style', doc.style),
    `>`,
    `<header class="creature-header">`,
    `<${h} class="creature-name">${name}</${h}>`,
    doc.sizeTypeAlignment.length
      ? `<p class="creature-type">${inline(doc.sizeTypeAlignment)}</p>`
      : '',
    `</header>`,
    dl('creature-head', doc.head),
    classic ? special : '',
    abilitiesHtml(doc, inline),
    classic ? '' : special,
    dl('creature-stats', doc.stats),
    sections,
    variants,
    footerText,
    `<footer class="creature-footer">`,
    extras,
    notes,
    `<p class="creature-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
