/**
 * engine/preview.ts — one entity, rendered every way the manager can show it.
 *
 * Types 5etools-rebuild renders (spells so far) get its card plus the
 * Markdown, Discord and plain-text outputs; everything else gets
 * engine/render's sheet. Pure, so the browser and the server agree.
 *
 * engine/rebuild/ is a synced copy: `npm run rebuild:sync` refreshes it.
 */
import { siteHref } from './rebuild/core/links.ts';
import type { Edition } from './rebuild/core/sources.ts';
import {
  embedLength,
  spellToDiscordEmbed,
  spellToHtml,
  spellToMarkdown,
  spellToText,
  toSpellView,
  type DiscordEmbed,
  type SpellData,
  type SpellStyle,
} from './rebuild/spell/index.ts';

export type { DiscordEmbed, Edition, SpellStyle };

/** Every output for one entity, from 5etools-rebuild. */
export interface RichPreview {
  type: 'spell';
  /** The card: our own markup, styled by rebuild/spell/spell.css. Its
   * references link to site paths relative to the site's root
   * ("spells.html#fireball_xphb"), for the caller to open. */
  html: string;
  /** The card for the clipboard, linked like the Discord outputs. */
  shareHtml: string;
  /** For Obsidian: wiki-links, no frontmatter. */
  markdown: string;
  /** The Markdown subset Discord renders, for pasting into a message. */
  discord: string;
  embed: DiscordEmbed;
  /** Characters the embed counts toward Discord's 6000. */
  embedLength: number;
  text: string;
}

export interface PreviewOptions {
  /** Upstream's display style: 'one' (2024, its default) or 'classic'. */
  style?: SpellStyle;
  /** The file's `_meta.edition`, for sources upstream doesn't know. */
  edition?: Edition;
  /** The public site, for links in what's copied (the card's HTML, the
   * Discord outputs), which leaves this machine. Empty: no links. */
  siteBase?: string;
}

/** Schools as Discord embed colors, one hue each. */
const SCHOOL_COLORS: Record<string, number> = {
  abjuration: 0x3c8fd6,
  conjuration: 0xd6a03c,
  divination: 0x9bb7c9,
  enchantment: 0xd65fa8,
  evocation: 0xd64a3c,
  illusion: 0x8a5fd6,
  necromancy: 0x5f9e52,
  transmutation: 0xc9822e,
};

/** Types 5etools-rebuild can render. */
export const RICH_TYPES: ReadonlySet<string> = new Set(['spell']);

/**
 * The rebuild's outputs for `entity`, or null when it doesn't render this
 * type (or the entity is too broken to read), so the caller falls back.
 */
export function richPreview(
  type: string,
  entity: unknown,
  { style = 'one', edition, siteBase = '' }: PreviewOptions = {},
): RichPreview | null {
  if (!RICH_TYPES.has(type) || !isNamed(entity)) return null;
  try {
    const view = toSpellView(entity as SpellData, { style, edition });
    // The preview sits under the manager's own headings.
    const opts = { headingLevel: 3 } as const;
    const shared = {
      ...opts,
      href: siteBase ? siteHref(siteBase) : undefined,
    };
    const embed = spellToDiscordEmbed(view, {
      ...shared,
      schoolColor: (s) => SCHOOL_COLORS[s],
    });
    return {
      type: 'spell',
      html: spellToHtml(view, { ...opts, href: siteHref() }),
      shareHtml: spellToHtml(view, shared),
      // Obsidian links to notes, not the site.
      markdown: spellToMarkdown(view, { ...opts, flavor: 'obsidian' }),
      discord: spellToMarkdown(view, { ...shared, flavor: 'discord' }),
      embed,
      embedLength: embedLength(embed),
      text: spellToText(view),
    };
  } catch {
    return null;
  }
}

function isNamed(v: unknown): v is { name: string; source: string } {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.name === 'string' && typeof o.source === 'string';
}
