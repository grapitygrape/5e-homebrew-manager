// Generated copy, edits will be replaced.
/**
 * src/adventurebook/print.ts — a book document (doc.ts) as HTML, Markdown
 * or text: the name, the byline, then the chapters, whose sections head one
 * level below the name. `{@area}` tags link within the document.
 */
import { escapeHtml, htmlBlocks } from '../core/print/html.ts';
import { mdBlocks, type MarkdownOptions } from '../core/print/markdown.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import {
  bookRenderOptions,
  type BookDoc,
  type BookRenderOptions,
} from './doc.ts';

export function bookToHtml(doc: BookDoc, opts: BookRenderOptions = {}): string {
  const level = opts.headingLevel ?? 1;
  const o = { ...bookRenderOptions(doc, opts), sectionLevel: level + 1 };
  const byline = doc.byline
    ? `<p class="book-byline">${escapeHtml(doc.byline)}</p>`
    : '';
  const chapters = doc.chapters
    .map(
      (c) =>
        `<div class="book-chapter" data-chapter="${c.index}">${htmlBlocks(c.blocks, o, level + 1)}</div>`,
    )
    .join('');
  return `<article class="book book-${doc.prop}"><header class="book-header"><h${level} class="book-title">${escapeHtml(doc.name)}</h${level}>${byline}</header>${chapters}</article>`;
}

export function bookToMarkdown(
  doc: BookDoc,
  opts: MarkdownOptions & Pick<BookRenderOptions, 'chapterHref'>,
): string {
  const level = opts.headingLevel ?? 1;
  const o = {
    ...opts,
    ...bookRenderOptions(doc, opts),
    sectionLevel: level + 1,
  };
  const title =
    opts.flavor === 'discord'
      ? `**${doc.name}**`
      : `${'#'.repeat(level)} ${doc.name}`;
  return [
    title,
    doc.byline ? `*${doc.byline}*` : '',
    ...doc.chapters.map((c) => mdBlocks(c.blocks, o, level + 1)),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function bookToText(doc: BookDoc, opts: TextOptions = {}): string {
  return [
    doc.name,
    doc.byline,
    ...doc.chapters.map((c) => textBlocks(c.blocks, opts)),
  ]
    .filter(Boolean)
    .join('\n\n');
}
