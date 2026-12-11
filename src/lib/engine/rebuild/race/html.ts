// Generated copy of 5etools-rebuild src/race/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/html.ts — a race (species) as HTML, in our own markup.
 *
 * `race race-card` is the card layout; a list view would be `race race-row`
 * and share every inner class.
 */
import type { Block, Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import { raceBlocks, toRaceDoc } from './doc.ts';
import type { RaceView } from './view.ts';

const attr = (name: string, value: string | undefined) =>
  value === undefined || value === '' ? '' : ` ${name}="${escapeHtml(value)}"`;

/** The race's text alone, attributes first. */
export function raceBodyHtml(view: RaceView, opts: RenderOptions = {}) {
  return htmlBlocks(
    raceBlocks(toRaceDoc(view)),
    opts,
    (opts.headingLevel ?? 2) + 1,
  );
}

/** The table, then the page's Roll button. The button carries the
 * table's numbers; the host page binds it (`rollHeightWeight`) and writes
 * the result into the `<output>`. */
function heightWeight(view: RaceView, table: string): string {
  const hw = view.heightWeightRoll;
  if (!hw) return '';
  return [
    `<section class="race-height-weight">`,
    table,
    `<p class="race-height-weight-roll"`,
    attr('data-base-height', String(hw.baseHeight)),
    attr('data-height-mod', hw.heightMod),
    attr('data-base-weight', String(hw.baseWeight)),
    attr('data-weight-mod', hw.weightMod || '1'),
    `><button type="button">Roll</button> <output></output></p>`,
    `</section>`,
  ].join('');
}

export function raceToHtml(view: RaceView, opts: RenderOptions = {}): string {
  const doc = toRaceDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const blocks = (b: Block[]) => htmlBlocks(b, opts, level + 1);
  const section = (cls: string, b: Block[]) =>
    b.length ? `<section class="${cls}">${blocks(b)}</section>` : '';
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
  const notes = doc.sourceNotes.length
    ? `<p class="race-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';

  return [
    `<article class="race race-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    doc.isBaseRace ? ' data-base-race="true"' : '',
    attr(
      'data-version-of',
      doc.versionOf ? `${doc.versionOf.name}|${doc.versionOf.source}` : '',
    ),
    `>`,
    `<header class="race-header"><${h} class="race-name">${name}</${h}></header>`,
    section('race-attributes', doc.attributes),
    section('race-body', doc.body),
    section('race-npc-note', doc.npcNote),
    heightWeight(view, blocks(doc.heightWeight)),
    `<footer class="race-footer">`,
    notes,
    `<p class="race-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer>`,
    `</article>`,
  ].join('');
}
