// Generated copy of 5etools-rebuild src/item/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/discord.ts — an item as a Discord embed: the item's card for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts), which keeps it
 * inside Discord's limits.
 *
 * Laid out as the item page shows it, in its words and order: the italic
 * type line (with tier and subtype lines under it), then the value and
 * weight line, the damage, property and mastery lines, then the text. No
 * fields: Discord prints fields under the text, where the page has none.
 */
import { inlineText, text, type Block, type Inline } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { isSiteSource } from '../core/sources.ts';
import { toItemDoc } from './doc.ts';
import type { ResolvedItem } from './resolve.ts';
import type { ItemView } from './view.ts';

/** Whether the site has a page for a resolved item: not for a site's magic
 * variant of a homebrew base item ("Silvered Blunderbuss", XDMG), which
 * takes its variant's source. For `itemToDiscordEmbed`'s `onSite`. */
export const itemOnSite = (rec: ResolvedItem): boolean =>
  rec._baseSource === undefined || isSiteSource(rec._baseSource);

/** Non-blank lines as one paragraph, a line break between each, or
 * nothing. Blank ones are dropped: homebrew property templates can be " ". */
function lines(ls: Inline[][], wrap = (l: Inline[]): Inline[] => l): Block[] {
  const shown = ls.filter((l) => inlineText(l).trim());
  return shown.length
    ? [
        {
          kind: 'paragraph',
          children: shown.flatMap((l, i) => [
            ...(i ? [text('\n')] : []),
            ...wrap(l),
          ]),
        },
      ]
    : [];
}

export function itemToDiscordEmbed(
  view: ItemView,
  opts: DiscordOptions & {
    /** An embed color for a rarity ("very rare"); none by default. */
    rarityColor?: (rarity: string) => number | undefined;
    /** False when the site has no page for the item (`itemOnSite`). */
    onSite?: boolean;
  } = {},
): DiscordEmbed {
  const { rarityColor, onSite, ...rest } = opts;
  const doc = toItemDoc(view);
  const italic = (l: Inline[]): Inline[] => [{ kind: 'em', children: l }];
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      body: [
        ...lines([doc.typeRarity, doc.tier, doc.subtype], italic),
        ...lines([doc.costWeight, ...doc.stats]),
        ...doc.body,
      ],
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      color: doc.rarity ? rarityColor?.(doc.rarity) : undefined,
      more: 'Full item',
      onSite,
    },
    rest,
  );
}
