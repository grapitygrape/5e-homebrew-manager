// Generated copy, edits will be replaced.
/**
 * src/core/print/discord.ts — content as a Discord embed.
 *
 * A plain object discord.js accepts as is (`{ embeds: [embed] }`), so this
 * package doesn't depend on discord.js. Every content type builds a
 * `DiscordCard` (title, header fields, body blocks, footer) and
 * `cardToDiscordEmbed` prints it inside Discord's limits: fields that don't
 * fit become lines at the top of the description, and long text is cut at a
 * whole block, or at a whole line of a block too long to fit, and links to
 * the full page.
 */
import {
  inlineText,
  PAGE_TAG,
  text,
  type Block,
  type Inline,
  type RefNode,
  type RenderOptions,
  type TableBlock,
} from '../doc.ts';
import { fluffBlocks, type Fluff } from '../fluff.ts';
import { siteHref } from '../links.ts';
import type { RecordDoc } from '../record.ts';
import { isSiteSource } from '../sources.ts';
import { mdBlocks, mdInline, mdUrl, type MarkdownOptions } from './markdown.ts';

/** The site `linkToSite` links to unless given another. */
export const DEFAULT_SITE_BASE = 'https://5e.tools/';

/** What every `…ToDiscordEmbed` takes. */
export interface DiscordOptions extends RenderOptions {
  /**
   * Link the title and refs to the 5etools site, but only where the record
   * or ref comes from a source the site has (`isSiteSource`): homebrew and
   * unknown sources stay plain text, since the site has no page for them.
   * Links into site pages (`link` entries) follow the source in their hash,
   * and are kept when it has none ("statgen.html#pointbuy").
   * Off by default. Links are placed by `href` when given, else by
   * `siteHref(siteBase)`. Without it, `href` links whatever it returns a
   * URL for, as before.
   */
  linkToSite?: boolean;
  /** The site `linkToSite` points at. Default https://5e.tools/. */
  siteBase?: string;
  /** Print each table's column labels as an italic line before its rows
   * ("*Belt · Str. · Rarity*"). On by default (decision 5); false prints
   * the rows alone. */
  tableLabels?: boolean;
  /** A record's fluff (src/core/fluff.ts), printed after its text, by the
   * record: off unless given (decision 27). */
  fluff?: (self: RefNode) => Fluff | null | undefined;
}

/** The `href` an embed links with: `href` as given, or with `linkToSite`,
 * the site's, for the sources the site has only. */
export function discordHref(
  opts: DiscordOptions,
): ((ref: RefNode) => string | null) | undefined {
  if (!opts.linkToSite) return opts.href;
  const place = opts.href ?? siteHref(opts.siteBase ?? DEFAULT_SITE_BASE);
  return (ref) => {
    const source = refSource(ref);
    return source === undefined || isSiteSource(source) ? place(ref) : null;
  };
}

/** A ref's source; for a link into a site page ("statgen.html#pointbuy",
 * "items.html#longsword_xphb"), the one its hash ends in, if any. */
function refSource(ref: RefNode): string | undefined {
  if (ref.source || ref.tag !== PAGE_TAG) return ref.source;
  let hash = ref.parts[1] ?? '';
  try {
    hash = decodeURIComponent(hash);
  } catch {
    // Not encoded after all: read it as it is.
  }
  hash = hash.split(',')[0];
  return /_([^_]+)$/.exec(hash)?.[1];
}

export interface DiscordField {
  name: string;
  value: string;
  inline: boolean;
}

export interface DiscordEmbed {
  title: string;
  url?: string;
  /** Absent when there's nothing to say (Discord rejects ""). */
  description?: string;
  color?: number;
  fields: DiscordField[];
  footer?: { text: string };
}

/** What a bot sends: `channel.send(message)`. */
export interface DiscordMessage {
  embeds: DiscordEmbed[];
}

/** As @discordjs/builders 1.14.1 checks them. */
export const DISCORD_LIMITS = {
  title: 256,
  description: 4096,
  fieldName: 256,
  fieldValue: 1024,
  fields: 25,
  footer: 2048,
  total: 6000,
} as const;

/** The characters Discord counts toward its 6000 total. */
export function embedLength(e: DiscordEmbed): number {
  return (
    e.title.length +
    (e.description?.length ?? 0) +
    e.fields.reduce((n, f) => n + f.name.length + f.value.length, 0) +
    (e.footer?.text.length ?? 0)
  );
}

/** Cut at the last space that fits, with an ellipsis. */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The leading lines of `s` that fit in `max`, else `clip`. Markdown never
 * runs bold or a link across a line, so whole lines keep markup whole. */
function leadingLines(s: string, max: number): string {
  const cut = s.slice(0, max + 1).lastIndexOf('\n');
  return cut > 0 ? s.slice(0, cut).trimEnd() : clip(s, max);
}

/**
 * Whole chunks, joined by `sep`, until the next one won't fit with `more`.
 * A chunk too long to ever fit whole (one long section, a big table) keeps
 * the lines of it that fit.
 */
export function fitChunks(
  chunks: string[],
  sep: string,
  max: number,
  more: string,
): string {
  const all = chunks.join(sep);
  if (all.length <= max) return all;
  const room = max - sep.length - more.length;
  if (room <= 0) return '';
  let out = '';
  for (const c of chunks) {
    const next = out ? `${out}${sep}${c}` : c;
    if (next.length <= room) {
      out = next;
      continue;
    }
    if (c.length > room) {
      const left = out ? room - out.length - sep.length : room;
      const part = left > 0 ? leadingLines(c, left) : '';
      if (part) out = out ? `${out}${sep}${part}` : part;
    }
    break;
  }
  return `${out}${sep}${more}`;
}

/** One thing as an embed, before printing. Every content type builds one. */
export interface DiscordCard {
  /** The thing itself, so `href` gives the embed's URL. Bare entries have
   * none, and no URL. */
  self?: RefNode;
  title: string;
  /** An italic line before the body ("Level 3 Evocation"). */
  subtitle?: Inline[];
  /** Header lines, inline unless `inline: false`. Empty ones are dropped. */
  fields?: { label: string; value: Inline[]; inline?: boolean }[];
  body: Block[];
  /** A line after the body (a spell's "Classes" note). */
  note?: Inline[];
  /** Plain footer parts, joined by " · " and cut to fit before… */
  footerNotes?: string[];
  /** …the source line, which is never cut. */
  sourceLine: string;
  color?: number;
  /** The link text when the body is cut ("Full spell"). */
  more: string;
  /** False when the site has no page for the thing although its source is
   * one the site has (a site's magic variant of a homebrew base item):
   * `linkToSite` then leaves the title unlinked. */
  onSite?: boolean;
}

/** The record's fluff text as description chunks, when asked for. */
function fluffChunks(
  card: DiscordCard,
  fluffFor: DiscordOptions['fluff'],
  o: MarkdownOptions,
): string[] {
  const fluff = card.self && fluffFor?.(card.self);
  if (!fluff) return [];
  const { entries } = fluffBlocks(card.title, fluff);
  return entries.map((b) => mdBlocks([b], o, 3));
}

export function cardToDiscordEmbed(
  card: DiscordCard,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const {
    linkToSite: _l,
    siteBase: _b,
    tableLabels = true,
    fluff: fluffFor,
    ...rest
  } = opts;
  const href = discordHref(opts);
  const o: MarkdownOptions = {
    ...rest,
    ...(href ? { href } : {}),
    flavor: 'discord',
    links: 'url',
  };
  const L = DISCORD_LIMITS;
  const url =
    (opts.linkToSite && card.onSite === false
      ? null
      : card.self && href?.(card.self)) ?? undefined;

  const title = clip(card.title, L.title);
  // A field past 25, or with a value too long for one, is folded into the
  // description as a "**Label:** value" line, before the body.
  const all = (card.fields ?? [])
    .map((f) => ({
      name: clip(f.label, L.fieldName),
      value: mdInline(f.value, o),
      inline: f.inline ?? true,
    }))
    .filter((f) => f.name && f.value.trim());
  const fields: DiscordField[] = [];
  const folded: DiscordField[] = [];
  for (const f of all)
    (fields.length < L.fields && f.value.length <= L.fieldValue
      ? fields
      : folded
    ).push(f);

  // Footers don't render Markdown: plain text, the source line always last.
  const footerRoom = L.footer - card.sourceLine.length - 3;
  const notes = card.footerNotes ?? [];
  const footerText = [
    notes.length ? clip(notes.join(' · '), footerRoom) : '',
    card.sourceLine,
  ]
    .filter(Boolean)
    .join(' · ');

  const fieldsLength = () =>
    fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
  // Past the 6000 total, the last fields move into the description too,
  // and more of them while the first folded line wouldn't fit whole there.
  // Folded lines come before the body, so the body is cut first.
  const subtitle = card.subtitle?.length
    ? `*${mdInline(card.subtitle, o)}*`
    : '';
  const more = url ? `… [${card.more}](${mdUrl(url)})` : '…';
  const foldedLines = () =>
    folded
      .toSorted((a, b) => all.indexOf(a) - all.indexOf(b))
      .map((f) => `**${f.name}:** ${f.value}`);
  const room = () =>
    Math.min(
      L.description,
      L.total - title.length - fieldsLength() - footerText.length,
    );
  const need = () =>
    (subtitle ? subtitle.length + 2 : 0) +
    (foldedLines()[0]?.length ?? 0) +
    more.length +
    2;
  while (fields.length && room() < 0) folded.push(fields.pop()!);
  while (
    fields.length &&
    folded.length &&
    need() > room() &&
    need() <= L.description
  )
    folded.push(fields.pop()!);

  const used = title.length + fieldsLength() + footerText.length;
  const body = tableLabels ? withTableLabels(card.body) : card.body;
  const chunks = [
    subtitle,
    foldedLines().join('\n'),
    ...body.map((b) => mdBlocks([b], o, 3)),
    card.note?.length ? mdInline(card.note, o) : '',
    ...fluffChunks(card, fluffFor, o),
  ].filter(Boolean);
  const description = fitChunks(
    chunks,
    '\n\n',
    Math.min(L.description, L.total - used),
    more,
  );

  return {
    title,
    ...(url ? { url } : {}),
    ...(description ? { description } : {}),
    ...(card.color != null ? { color: card.color } : {}),
    fields,
    ...(footerText ? { footer: { text: footerText } } : {}),
  };
}

/** Any record with name, source and entries, before its type has a
 * renderer of its own: the title, the entries, the source line. */
export function recordToDiscordEmbed(
  doc: RecordDoc,
  opts: DiscordOptions & { more?: string } = {},
): DiscordEmbed {
  const { more = 'Full entry', ...rest } = opts;
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      body: doc.body,
      sourceLine: doc.sourceLine,
      more,
    },
    rest,
  );
}

/**
 * Tables with their column labels as an italic first row, for printers
 * without a header row: "*Belt · Str. · Rarity*". A column group folds its
 * title in ("Spell Slots per Spell Level: 1st, 2nd, …") in place of its own
 * line. The Markdown printer prints a row whose first cell is empty as is,
 * without a bold lead-in.
 */
export function withTableLabels(blocks: Block[]): Block[] {
  return blocks.map((b): Block => {
    switch (b.kind) {
      case 'section':
      case 'quote':
        return { ...b, children: withTableLabels(b.children) };
      case 'list':
        return {
          ...b,
          items: b.items.map((i) => ({
            ...i,
            children: withTableLabels(i.children),
          })),
        };
      case 'table':
        return labelTable(b);
      default:
        return b;
    }
  });
}

function labelTable(b: TableBlock): TableBlock {
  const { groups, outerGroups, ...table } = b;
  const rows = b.rows.map((r) => r.map(withTableLabels));
  const shown = (n: Inline[]) => !!inlineText(n).trim();
  const join = (parts: Inline[][], sep: string) =>
    parts.flatMap((p, i) => (i ? [text(sep), ...p] : p));
  const label = (i: number) => b.columns[i]?.label ?? [];
  const parts: Inline[][] = [];
  let at = 0;
  for (const g of groups ?? []) {
    const cols = Array.from({ length: g.span }, (_, i) => label(at + i));
    at += g.span;
    if (shown(g.label))
      parts.push(
        cols.some(shown)
          ? [...g.label, text(': '), ...join(cols.filter(shown), ', ')]
          : g.label,
      );
    else parts.push(...cols.filter(shown));
  }
  for (; at < b.columns.length; at++)
    if (shown(label(at))) parts.push(label(at));
  // Wider groups (a third header row and up) lead, each with the labels of
  // the columns it covers.
  for (const row of [...(outerGroups ?? [])].reverse()) {
    let from = 0;
    const lead: Inline[][] = [];
    for (const g of row) {
      const cols = Array.from({ length: g.span }, (_, i) => label(from + i));
      from += g.span;
      if (shown(g.label))
        lead.push(
          cols.some(shown)
            ? [...g.label, text(': '), ...join(cols.filter(shown), ', ')]
            : g.label,
        );
    }
    parts.unshift(...lead);
  }
  if (!parts.length) return { ...b, rows };
  const line: Block = {
    kind: 'paragraph',
    children: [{ kind: 'em', children: join(parts, ' · ') }],
  };
  return { ...table, rows: [[[], [line]], ...rows] };
}

/** What Discord would reject: a limit passed, an empty string, a url that
 * isn't http(s). */
export function embedLimitProblems(e: DiscordEmbed): string[] {
  const L = DISCORD_LIMITS;
  const out: string[] = [];
  const check = (what: string, s: string | undefined, max: number) => {
    if (s !== undefined && !s.trim()) out.push(`empty ${what}`);
    if (s && s.length > max) out.push(`${what} ${s.length} > ${max}`);
  };
  check('title', e.title, L.title);
  check('description', e.description, L.description);
  check('footer', e.footer?.text, L.footer);
  for (const f of e.fields) {
    check('field name', f.name, L.fieldName);
    check(`field ${f.name}`, f.value, L.fieldValue);
  }
  if (e.fields.length > L.fields) out.push(`${e.fields.length} fields`);
  if (embedLength(e) > L.total) out.push(`total ${embedLength(e)}`);
  if (e.url !== undefined && !/^https?:\/\/\S+$/.test(e.url))
    out.push(`url not http(s): ${e.url}`);
  return out;
}
