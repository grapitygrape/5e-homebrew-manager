// Generated copy of 5etools-rebuild src/class/html.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/html.ts — a class or subclass as HTML, in our own markup.
 *
 * `class class-card`: the header, the sidebar (`class-sidebar`, a
 * `class-sidebar-section` per part with its `data-key`), the class table
 * (`class-table`), the features (`class-features`, each a `class-feature`
 * with `data-level`) and the footer. `subclass subclass-card` is a
 * subclass's own card. `classPageHtml` is the class page with each
 * subclass's features after the class feature that grants them.
 */
import type { Inline, RenderOptions } from '../core/doc.ts';
import { escapeHtml, htmlBlocks, htmlInline } from '../core/print/html.ts';
import {
  classPageBlocks,
  toClassDoc,
  toSubclassDoc,
  type ClassDoc,
  type SubclassDoc,
} from './doc.ts';
import type { ClassView, SubclassView } from './view.ts';

const attr = (name: string, value: string | undefined | false) =>
  value === undefined || value === '' || value === false
    ? ''
    : ` ${name}="${escapeHtml(value)}"`;

const nameHtml = (doc: ClassDoc | SubclassDoc, opts: RenderOptions) => {
  const href = opts.href?.(doc.self);
  return href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
};

/** The class's features (and its "Class source" note), as HTML. */
export function classBodyHtml(view: ClassView, opts: RenderOptions = {}) {
  return htmlBlocks(toClassDoc(view).body, opts, (opts.headingLevel ?? 2) + 1);
}

function classHead(doc: ClassDoc, opts: RenderOptions) {
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const hs = `h${Math.min(6, level + 1)}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const line = (cls: string, nodes: Inline[]) =>
    nodes.length ? `<p class="${cls}">${inline(nodes)}</p>` : '';
  const sidebar = doc.sidebar.length
    ? `<aside class="class-sidebar">${doc.sidebar
        .map(
          (s) =>
            `<section class="class-sidebar-section" data-key="${escapeHtml(s.key)}"><${hs} class="class-sidebar-title">${escapeHtml(s.title)}</${hs}>${htmlBlocks(s.blocks, opts, level + 2)}</section>`,
        )
        .join('')}</aside>`
    : '';
  return [
    `<header class="class-header">`,
    `<${h} class="class-name">${nameHtml(doc, opts)}</${h}>`,
    line('class-subtitle', doc.nameSub),
    line('class-authors', doc.authors),
    `</header>`,
    sidebar,
    `<div class="class-table">${htmlBlocks([doc.table], opts, level + 1)}</div>`,
  ].join('');
}

function classFoot(doc: ClassDoc, opts: RenderOptions) {
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const notes = doc.sourceNotes.length
    ? `<p class="class-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';
  return `<footer class="class-footer">${notes}<p class="class-source">${escapeHtml(doc.sourceLine)}</p></footer>`;
}

const openClass = (doc: ClassDoc) =>
  [
    `<article class="class class-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-style', doc.style),
    attr('data-edition', doc.facts.edition),
    attr('data-hit-die', doc.facts.hitDie),
    attr('data-sidekick', doc.facts.isSidekick && 'true'),
    `>`,
  ].join('');

const sourceNote = (doc: ClassDoc, opts: RenderOptions) =>
  doc.classSourceNote.length
    ? `<p class="class-source-note">${htmlInline(doc.classSourceNote, opts)}</p>`
    : '';

export function classToHtml(view: ClassView, opts: RenderOptions = {}): string {
  const doc = toClassDoc(view);
  const level = opts.headingLevel ?? 2;
  const features = doc.features
    .map(
      (f) =>
        `<section class="class-feature"${attr('data-level', String(f.level))}${attr('data-gain-subclass', f.gainSubclass && 'true')}${attr('data-variant', f.variant && 'true')}>${htmlBlocks(f.blocks, opts, level + 1)}</section>`,
    )
    .join('');
  return [
    openClass(doc),
    classHead(doc, opts),
    `<section class="class-features">${features}${sourceNote(doc, opts)}</section>`,
    classFoot(doc, opts),
    `</article>`,
  ].join('');
}

/** The class page: the class card with each subclass's features after the
 * class feature that grants them (subclasses in the order given). */
export function classPageHtml(
  view: ClassView,
  subclasses: SubclassView[],
  opts: RenderOptions = {},
): string {
  const doc = toClassDoc(view);
  const level = opts.headingLevel ?? 2;
  const body = classPageBlocks(doc, subclasses.map(toSubclassDoc));
  return [
    openClass(doc),
    classHead(doc, opts),
    `<section class="class-features">${htmlBlocks(body, opts, level + 1)}</section>`,
    classFoot(doc, opts),
    `</article>`,
  ].join('');
}

export function subclassToHtml(
  view: SubclassView,
  opts: RenderOptions = {},
): string {
  const doc = toSubclassDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const features = doc.features
    .map(
      (f) =>
        `<section class="subclass-feature"${attr('data-level', String(f.level))}${attr('data-variant', f.variant && 'true')}>${htmlBlocks(f.blocks, opts, level + 1)}</section>`,
    )
    .join('');
  const notes = doc.sourceNotes.length
    ? `<p class="subclass-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';
  return [
    `<article class="subclass subclass-card"`,
    attr('data-name', doc.name),
    attr('data-source', doc.source),
    attr('data-class', doc.className),
    attr('data-class-source', doc.classSource),
    attr('data-style', doc.style),
    attr('data-edition', doc.facts.edition),
    `>`,
    `<header class="subclass-header"><${h} class="subclass-name">${nameHtml(doc, opts)}</${h}>`,
    `<p class="subclass-class">${escapeHtml(doc.className)} subclass</p></header>`,
    doc.table
      ? `<div class="subclass-table">${htmlBlocks([doc.table], opts, level + 1)}</div>`
      : '',
    `<section class="subclass-features">${features}</section>`,
    `<footer class="subclass-footer">${notes}<p class="subclass-source">${escapeHtml(doc.sourceLine)}</p></footer>`,
    `</article>`,
  ].join('');
}
