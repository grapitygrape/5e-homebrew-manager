// Generated copy of 5etools-rebuild src/core/print/entries-card.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/print/entries-card.ts — entries with no record around them (a
 * pasted `{"type": "entries", …}`), printed every way a card is, for
 * previewing one: HTML, Markdown, text and a Discord embed.
 *
 * `entries-card` is the HTML root, so card.css gives the entries the same
 * look as inside any card. With no name or source of its own there is no
 * header or footer; a lone named entry heads the Discord embed instead.
 */
import { inlineText, type Block, type RenderOptions } from '../doc.ts';
import { parseEntries, type EntryContext } from '../entries.ts';
import type { Entry } from '../types.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from './discord.ts';
import { htmlBlocks } from './html.ts';
import { mdBlocks, type MarkdownOptions } from './markdown.ts';
import { textBlocks, type TextOptions } from './text.ts';

/** Depth 0, as upstream renders an entry on its own: a named entry is a
 * heading, not a run-in title. */
const blocks = (entry: Entry, ctx: EntryContext) => parseEntries(entry, 0, ctx);

export function entriesToHtml(
  entry: Entry,
  opts: RenderOptions & EntryContext = {},
): string {
  const body = htmlBlocks(blocks(entry, opts), opts, opts.headingLevel ?? 2);
  return `<div class="entries-card">${body}</div>`;
}

export function entriesToMarkdown(
  entry: Entry,
  o: MarkdownOptions & EntryContext,
): string {
  return mdBlocks(blocks(entry, o), o, o.headingLevel ?? 2);
}

export function entriesToText(
  entry: Entry,
  opts: TextOptions & EntryContext = {},
): string {
  return textBlocks(blocks(entry, opts), opts);
}

/** A lone named entry gives the embed its title; anything else is all
 * body, untitled. */
export function entriesToDiscordEmbed(
  entry: Entry,
  opts: DiscordOptions & EntryContext = {},
): DiscordEmbed {
  const all = blocks(entry, opts);
  const [only] = all;
  const titled =
    all.length === 1 &&
    only.kind === 'section' &&
    only.variant === 'entries' &&
    only.title
      ? only
      : null;
  const body: Block[] = titled ? titled.children : all;
  return cardToDiscordEmbed(
    {
      title: titled?.title ? inlineText(titled.title) : '',
      body,
      sourceLine: '',
      more: 'Full entry',
    },
    opts,
  );
}
