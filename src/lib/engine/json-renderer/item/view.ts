// Generated copy, edits will be replaced.
/**
 * src/item/view.ts — an item as plain display data.
 *
 * Every output builds from an ItemView, so the rules for what an item shows
 * live here once. Header text and entries keep their inline tags; each
 * output decides how to render them.
 */
import { uppercaseFirst } from '../core/case.ts';
import { auditRecord, type Audit } from '../core/audit.ts';
import { sourceNotes } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import { lootTables, itemText, seeAlso } from './entries.ts';
import type { Excluded } from './exclude.ts';
import {
  costWeight,
  damageLines,
  hbmPriceParts,
  masteryText,
  propertiesText,
  typeRarityLines,
  valueText,
  weightText,
  type ItemData,
  type ItemLookups,
  type ItemStyle,
} from './format.ts';
import { itemKind, type ItemKind, type ResolvedItem } from './resolve.ts';

export interface ItemView {
  name: string;
  source: string;
  page?: number;
  style: ItemStyle;
  /** Plain facts, for data attributes and frontmatter. */
  kind: ItemKind;
  /** As the data has it ("very rare", "none"). */
  rarity?: string;
  attunement?: 'required' | 'optional';
  /** "Weapon, Very Rare (Requires Attunement)": the italic line. */
  typeRarity: string;
  /** "Martial Weapon, Melee Weapon". */
  subtype: string;
  /** "Major Tier". */
  tier: string;
  /** "15 GP, 3 lb.": value and weight as upstream joins them. */
  costWeight: string;
  /** "15 GP"; "" when none. With `priceOverride: 'replace'`, the DM's
   * range ("25 GP – 60 GP") where 5e-homebrew-manager set one. */
  value: string;
  /** 5e-homebrew-manager's price facts ("DM range: 25 GP – 60 GP ·
   * Original: 50 GP"), shown after the cost; only with `priceOverride`
   * 'alongside' (or 'replace', without the range), and only on items the
   * manager priced. */
  priceNote?: string;
  /** "3 lb."; "" when none. */
  weight: string;
  /** AC, damage, speed, a vehicle's lines: one string per line. */
  damage: string[];
  properties: string;
  mastery: string;
  /** The item's text with everything upstream merges in. */
  entries: Entry[];
  additionalEntries: Entry[];
  /** Loot tables, sorted ("Found On: …"). */
  lootTables: string[];
  /** "{@note See also: …}" lines. */
  seeAlso: string[];
  /** "Reprinted as …", "Also found in …" and the like, beside the source. */
  sourceNotes: string[];
}

export interface ItemViewOptions {
  style: ItemStyle;
  /** `itemLookups(siteItemsBase, …brew)`. */
  lookups: ItemLookups;
  /**
   * 5e-homebrew-manager's `hbmPrice` (its DM's price range and the value
   * it replaced; the DM's price is already the item's `value`):
   * - 'hide' (default): the value only, as ..\5e's item page shows it;
   * - 'alongside': the value, then `priceNote` with the range and the
   *   original value, as the hover on ..\5e's compact item view says;
   * - 'replace': the range in place of the value, then `priceNote` with
   *   the rest.
   */
  priceOverride?: 'hide' | 'replace' | 'alongside';
  /** Notes where the view differs from upstream's (src/core/audit.ts). */
  audit?: Audit;
  /** The host's blocklist: a generic variant's base items leave out the
   * pairs it hides (exclude.ts). Default: nothing hidden. */
  excluded?: Excluded;
}

/** `item`: one record from `resolveItems` / `resolveBrewItems`. */
export function toItemView(
  item: ResolvedItem | ItemData,
  { style, lookups, priceOverride = 'hide', audit, excluded }: ItemViewOptions,
): ItemView {
  const it = item as ItemData;
  const text = itemText(it, { style, lookups, audit, excluded });
  const lines = typeRarityLines(it, style, lookups);
  const req = it.reqAttune;
  if (it.currencyConversion && audit)
    audit.note({
      kind: 'currency-conversion-unread',
      record: auditRecord(it),
      where: 'currencyConversion',
      detail: String(it.currencyConversion),
    });
  const price = priceOverride === 'hide' ? null : hbmPriceParts(it, style);
  const replace = priceOverride === 'replace' && !!price?.range;
  const value = replace ? price!.range : valueText(it, style);
  const weight = weightText(it);
  const priceNote = price
    ? [
        replace || !price.range ? '' : `DM range: ${price.range}`,
        price.plusBase,
        price.original,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  return {
    name: it.name,
    source: it.source,
    page: it.page,
    style,
    kind: itemKind(item as ResolvedItem) ?? 'item',
    rarity: it.rarity,
    ...(req
      ? {
          attunement:
            req === 'optional' ? ('optional' as const) : ('required' as const),
        }
      : {}),
    ...lines,
    costWeight: replace
      ? uppercaseFirst([value, weight].filter(Boolean).join(', '))
      : costWeight(it, style),
    value,
    ...(priceNote ? { priceNote } : {}),
    weight,
    damage: damageLines(it, style),
    properties: propertiesText(it, style, lookups, audit),
    mastery: masteryText(it),
    entries: text.entries,
    additionalEntries: text.additionalEntries,
    lootTables: lootTables(it),
    seeAlso: seeAlso(it),
    sourceNotes: sourceNotes(
      { ...it, additionalSources: text.additionalSources },
      { tag: 'item' },
    ),
  };
}
