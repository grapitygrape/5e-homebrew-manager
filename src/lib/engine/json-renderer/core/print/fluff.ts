// Generated copy, edits will be replaced.
/**
 * src/core/print/fluff.ts — a record's fluff (src/core/fluff.ts) printed
 * beneath its content, in every output but Discord (where
 * `DiscordOptions.fluff` adds it, src/core/print/discord.ts).
 *
 * HTML: `<section class="record-fluff">` holding `record-fluff-entries`
 * (the Info tab) and `record-fluff-images` (the Images tab), placed as the
 * last thing inside a record's `<article>`, so a host can hide or style
 * it by class. Markdown and text: the fluff after the record.
 */
import type { RenderOptions } from '../doc.ts';
import { fluffBlocks, type Fluff } from '../fluff.ts';
import { htmlBlocks } from './html.ts';
import { mdBlocks, type MarkdownOptions } from './markdown.ts';
import { textBlocks } from './text.ts';

/** The fluff as its own section; "" when there's none. */
export function fluffToHtml(
  name: string,
  fluff: Fluff | null | undefined,
  opts: RenderOptions = {},
): string {
  if (!fluff) return '';
  const { entries, images } = fluffBlocks(name, fluff);
  if (!entries.length && !images.length) return '';
  const level = (opts.headingLevel ?? 2) + 1;
  return [
    `<section class="record-fluff">`,
    entries.length
      ? `<div class="record-fluff-entries">${htmlBlocks(entries, opts, level)}</div>`
      : '',
    images.length
      ? `<div class="record-fluff-images">${htmlBlocks(images, opts, level)}</div>`
      : '',
    `</section>`,
  ].join('');
}

/** A record's HTML with its fluff as the last thing in its `<article>`
 * (after it, for HTML without one). */
export function withFluffHtml(
  html: string,
  name: string,
  fluff: Fluff | null | undefined,
  opts: RenderOptions = {},
): string {
  const section = fluffToHtml(name, fluff, opts);
  if (!section) return html;
  const at = html.lastIndexOf('</article>');
  return at < 0 ? html + section : html.slice(0, at) + section + html.slice(at);
}

/** A record's Markdown with its fluff after it. */
export function withFluffMarkdown(
  md: string,
  name: string,
  fluff: Fluff | null | undefined,
  o: MarkdownOptions,
): string {
  if (!fluff) return md;
  const { entries, images } = fluffBlocks(name, fluff);
  const level = (o.headingLevel ?? 2) + 1;
  return [md, mdBlocks(entries, o, level), mdBlocks(images, o, level)]
    .filter(Boolean)
    .join('\n\n');
}

/** A record's text with its fluff after it. */
export function withFluffText(
  text: string,
  name: string,
  fluff: Fluff | null | undefined,
): string {
  if (!fluff) return text;
  const { entries, images } = fluffBlocks(name, fluff);
  return [text, textBlocks(entries), textBlocks(images)]
    .filter(Boolean)
    .join('\n\n');
}
