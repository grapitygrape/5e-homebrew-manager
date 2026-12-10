// Generated copy of 5etools-rebuild src/spell/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/html.ts — a spell as HTML, in our own markup.
 *
 * `spell spell-card` is the card layout; a list view would be
 * `spell spell-row` and share every inner class. The facts other sites
 * might style by (level, school, concentration, ritual) are data attributes.
 */
import type { RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { toSpellDoc } from './doc.ts';
import type { SpellView } from './view.ts';

const attr = (name: string, value: string | number | undefined) =>
  value === undefined || value === ''
    ? ''
    : ` ${name}="${escapeHtml(String(value))}"`;
const flag = (name: string, on: boolean) => (on ? ` ${name}` : '');

/** Description and "At Higher Levels". */
export function spellBodyHtml(view: SpellView, opts: RenderOptions = {}) {
  return htmlBlocks(toSpellDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

export function spellToHtml(view: SpellView, opts: RenderOptions = {}): string {
  const doc = toSpellDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Parameters<typeof htmlInline>[0]) =>
    htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);

  // Each pair in its own <div> (valid in a <dl>), so CSS can hang a long
  // value under its label, as printed books do.
  const pair = (label: string, value: string) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const meta = doc.meta.length
    ? `<dl class="spell-meta">${doc.meta
        .map((m) => pair(m.label, inline(m.value)))
        .join('')}</dl>`
    : '';
  const body = doc.body.length
    ? `<section class="spell-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
    : '';
  const sources = doc.sources.length
    ? `<dl class="spell-sources">${doc.sources
        .map((l) => pair(l.label, l.refs.map(inline).join(', ')))
        .join('')}</dl>`
    : '';
  const note = doc.sourcesNote.length
    ? `<p class="spell-sources-note">${inline(doc.sourcesNote)}</p>`
    : '';
  const notes = doc.sourceNotes.length
    ? `<p class="spell-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="spell spell-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-level', doc.level),
    attr('data-school', doc.school),
    attr('data-style', doc.style),
    flag('data-concentration', doc.concentration),
    flag('data-ritual', doc.ritual),
    `>`,
    `<header class="spell-header">`,
    `<${h} class="spell-name">${name}</${h}>`,
    doc.levelSchool.length
      ? `<p class="spell-level-school">${inline(doc.levelSchool)}</p>`
      : '',
    `</header>`,
    meta,
    body,
    `<footer class="spell-footer">`,
    sources,
    note,
    notes,
    `<p class="spell-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
