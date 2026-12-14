// Generated copy, edits will be replaced.
/**
 * src/core/simple-record.ts — records that are a name, some text and a
 * source, and that upstream shows only as a hover (senses, item
 * properties, legendary groups): one view shape, and every output for it.
 *
 * A type builds a SimpleRecordView (its text as entries, and the depth
 * upstream renders them at); `simpleRecordToBlocks` is its compact view
 * (what an embed shows), and the printers put the name above it and the
 * source below. `simple-record simple-record-card` is the HTML root, with
 * the type's own class beside it (`sense-card`).
 */
import { inlineText, lineBlock, type Block, type Inline } from './doc.ts';
import type { RenderOptions } from './doc.ts';
import { parseEntries } from './entries.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from './print/discord.ts';
import { escapeHtml, htmlBlocks, htmlInline } from './print/html.ts';
import {
  mdBlocks,
  mdInline,
  mdUrl,
  type MarkdownOptions,
} from './print/markdown.ts';
import { textBlocks, type TextOptions } from './print/text.ts';
import { toRecordDoc, type RecordDoc } from './record.ts';
import { parseInline } from './tags.ts';
import type { Entry } from './types.ts';

export interface SimpleRecordView {
  /** The reference tag and CSS name: "sense", "itemProperty". */
  tag: string;
  name: string;
  source: string;
  page?: number;
  style: 'classic' | 'one';
  /** The text, as upstream's hover renders it, at `depth`. */
  entries: Entry[];
  depth: number;
  /** The prerequisite line above the text (Renderer.generic), if any. */
  prerequisite?: string;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

export interface SimpleRecordDoc extends RecordDoc {
  sourceNotes: Inline[][];
}

export function toSimpleRecordDoc(view: SimpleRecordView): SimpleRecordDoc {
  return {
    ...toRecordDoc(
      { name: view.name, source: view.source, page: view.page },
      view.tag,
    ),
    body: [
      ...(view.prerequisite ? [lineBlock(parseInline(view.prerequisite))] : []),
      ...parseEntries(view.entries, view.depth, { style: view.style }),
    ],
    sourceNotes: view.sourceNotes.map(parseInline),
  };
}

/** The compact view: the text alone. */
export const simpleRecordToBlocks = (view: SimpleRecordView): Block[] =>
  toSimpleRecordDoc(view).body;

const cssName = (tag: string) => tag.toLowerCase();

export function simpleRecordToHtml(
  view: SimpleRecordView,
  opts: RenderOptions = {},
): string {
  const doc = toSimpleRecordDoc(view);
  const level = opts.headingLevel ?? 2;
  const h = `h${level}`;
  const inline = (nodes: Inline[]) => htmlInline(nodes, opts);
  const href = opts.href?.(doc.self);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(doc.name)}</a>`
    : escapeHtml(doc.name);
  const cls = cssName(view.tag);
  const notes = doc.sourceNotes.length
    ? `<p class="simple-record-source-notes">${doc.sourceNotes.map(inline).join('. ')}.</p>`
    : '';
  return [
    `<article class="simple-record simple-record-card ${cls}-card"`,
    ` data-name="${escapeHtml(doc.name)}" data-source="${escapeHtml(doc.source)}"`,
    ` data-style="${view.style}">`,
    `<header class="simple-record-header"><${h} class="simple-record-name">${name}</${h}></header>`,
    doc.body.length
      ? `<section class="simple-record-body">${htmlBlocks(doc.body, opts, level + 1)}</section>`
      : '',
    `<footer class="simple-record-footer">${notes}`,
    `<p class="simple-record-source">${escapeHtml(doc.sourceLine)}</p>`,
    `</footer></article>`,
  ].join('');
}

export function simpleRecordToMarkdown(
  view: SimpleRecordView,
  o: MarkdownOptions,
): string {
  const doc = toSimpleRecordDoc(view);
  const level = o.headingLevel ?? 2;
  const inline = (n: Inline[]) => mdInline(n, o);
  const text = (s: string) => mdInline([{ kind: 'text', text: s }], o);
  // The note is the record, so only URL mode links its own name.
  const mode = o.links ?? (o.flavor === 'obsidian' ? 'wiki' : 'url');
  const href = mode === 'url' ? o.href?.(doc.self) : null;
  const name = href
    ? `[${inline(doc.self.children)}](${mdUrl(href)})`
    : inline(doc.self.children);
  return [
    o.frontmatter && o.flavor === 'obsidian'
      ? `---\nname: ${JSON.stringify(doc.name)}\nsource: ${JSON.stringify(doc.source)}\n---`
      : '',
    o.flavor === 'discord' ? `**${name}**` : `${'#'.repeat(level)} ${name}`,
    mdBlocks(doc.body, o, level + 1),
    doc.sourceNotes.length ? `${doc.sourceNotes.map(inline).join('. ')}.` : '',
    `*${text(doc.sourceLine)}*`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function simpleRecordToText(
  view: SimpleRecordView,
  opts: TextOptions = {},
): string {
  const doc = toSimpleRecordDoc(view);
  return [
    doc.name,
    textBlocks(doc.body, opts),
    [
      doc.sourceNotes.length
        ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
        : '',
      doc.sourceLine,
    ]
      .filter(Boolean)
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function simpleRecordToDiscordEmbed(
  view: SimpleRecordView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toSimpleRecordDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [],
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full entry',
    },
    opts,
  );
}

/** Both forms at once, for a Copy button. */
export function simpleRecordToClipboard(
  view: SimpleRecordView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: simpleRecordToHtml(view, opts),
    text: simpleRecordToText(view, opts),
  };
}
