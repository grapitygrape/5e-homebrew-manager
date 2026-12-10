// Generated copy of 5etools-rebuild src/spell/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/discord.ts — a spell as a Discord embed.
 *
 * A plain object discord.js accepts as is (`{ embeds: [embed] }`), so this
 * package doesn't depend on discord.js. Every part is kept inside Discord's
 * limits: long text is cut at a whole block and links to the full spell.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import {
  mdBlocks,
  mdInline,
  type MarkdownOptions,
  mdUrl,
} from '../core/print/markdown.ts';
import { toSpellDoc } from './doc.ts';
import type { SpellView } from './view.ts';

export interface DiscordEmbed {
  title: string;
  url?: string;
  /** Absent when the spell has nothing to say (Discord rejects ""). */
  description?: string;
  color?: number;
  fields: { name: string; value: string; inline: boolean }[];
  footer?: { text: string };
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
function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Whole chunks, joined by `sep`, until the next one won't fit with `more`. */
function fitChunks(
  chunks: string[],
  sep: string,
  max: number,
  more: string,
): string {
  const all = chunks.join(sep);
  if (all.length <= max) return all;
  const room = max - sep.length - more.length;
  let out = '';
  for (const c of chunks) {
    const next = out ? `${out}${sep}${c}` : c;
    if (next.length > room) break;
    out = next;
  }
  // Not even the first chunk fits whole: cut inside it.
  if (!out) out = clip(chunks[0] ?? '', room);
  return `${out}${sep}${more}`;
}

export function spellToDiscordEmbed(
  view: SpellView,
  opts: RenderOptions & {
    /** An embed color for a school ("evocation"); none by default. */
    schoolColor?: (school: string) => number | undefined;
  } = {},
): DiscordEmbed {
  const doc = toSpellDoc(view);
  const o: MarkdownOptions = { ...opts, flavor: 'discord', links: 'url' };
  const L = DISCORD_LIMITS;
  const url = opts.href?.(doc.self) ?? undefined;

  const title = clip(doc.name, L.title);
  const fields = doc.meta
    .map((m) => ({
      name: m.label,
      value: clip(mdInline(m.value, o), L.fieldValue),
      inline: true,
    }))
    .filter((f) => f.value);

  // Footers don't render Markdown: plain text, the source line always last.
  const sourceLine = doc.sourceLine;
  const footerParts = [
    ...doc.sources.map(
      (l) => `${l.label}: ${l.refs.map(inlineText).join(', ')}`,
    ),
    ...doc.sourceNotes.map(inlineText),
  ];
  const footerRoom = L.footer - sourceLine.length - 3;
  const footerText = [
    footerParts.length ? clip(footerParts.join(' · '), footerRoom) : '',
    sourceLine,
  ]
    .filter(Boolean)
    .join(' · ');

  const used =
    title.length +
    fields.reduce((n, f) => n + f.name.length + f.value.length, 0) +
    footerText.length;
  const chunks = [
    doc.levelSchool.length ? `*${mdInline(doc.levelSchool, o)}*` : '',
    ...doc.body.map((b) => mdBlocks([b], o, 3)),
    doc.sourcesNote.length ? mdInline(doc.sourcesNote, o) : '',
  ].filter(Boolean);
  const description = fitChunks(
    chunks,
    '\n\n',
    Math.min(L.description, L.total - used),
    url ? `… [Full spell](${mdUrl(url)})` : '…',
  );

  const color = doc.school ? opts.schoolColor?.(doc.school) : undefined;
  return {
    title,
    ...(url ? { url } : {}),
    ...(description ? { description } : {}),
    ...(color != null ? { color } : {}),
    fields,
    footer: { text: footerText },
  };
}
