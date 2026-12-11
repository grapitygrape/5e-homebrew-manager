// Generated copy of 5etools-rebuild src/item/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/doc.ts — an ItemView read into nodes, ready for any printer.
 *
 * The view keeps 5etools' own tagged strings; this parses them once per
 * render, so every output (HTML, Markdown, text, Discord) prints the same
 * words. `itemToBlocks` lays the whole item out in core's node kinds, for
 * embedding (`itemEmbed`).
 */
import type { Block, Inline } from '../core/doc.ts';
import { recordIndex, type EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { ItemData, ItemStyle } from './format.ts';
import type { ItemKind, ResolvedItem } from './resolve.ts';
import { toItemView, type ItemView, type ItemViewOptions } from './view.ts';

export interface ItemDoc extends RecordDoc {
  style: ItemStyle;
  kind: ItemKind;
  rarity?: string;
  attunement?: 'required' | 'optional';
  /** Each empty when the item has none. */
  typeRarity: Inline[];
  subtype: Inline[];
  tier: Inline[];
  costWeight: Inline[];
  /** 5e-homebrew-manager's price facts (`ItemView.priceNote`); empty
   * unless asked for. */
  priceNote: Inline[];
  value: Inline[];
  weight: Inline[];
  /** One run per line: AC, damage, a vehicle's speed and crew, … */
  damage: Inline[][];
  properties: Inline[];
  mastery: Inline[];
  /** The stats lines in upstream's order: damage lines, properties,
   * mastery. */
  stats: Inline[][];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toItemDoc(view: ItemView): ItemDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'item',
  );
  const found: Block[] = view.lootTables.length
    ? [
        {
          kind: 'paragraph',
          children: parseInline(
            `{@b Found On:} ${view.lootTables.map((t) => `{@table ${t}}`).join(', ')}`,
          ),
        },
      ]
    : [];
  const damage = view.damage.map(parse);
  const properties = parse(view.properties);
  const mastery = parse(view.mastery);
  return {
    ...record,
    style: view.style,
    kind: view.kind,
    rarity: view.rarity,
    attunement: view.attunement,
    typeRarity: parse(view.typeRarity),
    subtype: parse(view.subtype),
    tier: parse(view.tier),
    costWeight: parse(view.costWeight),
    priceNote: parse(view.priceNote ?? ''),
    value: parse(view.value),
    weight: parse(view.weight),
    damage,
    properties,
    mastery,
    stats: [...damage, properties, mastery].filter((l) => l.length),
    // Depth 2, as upstream's item page, so named parts read "Name. Text…".
    body: [
      ...parseEntries(view.entries, 2),
      ...parseEntries(view.additionalEntries, 2),
      ...found,
      ...parseEntries(view.seeAlso, 2),
    ],
    sourceNotes: view.sourceNotes.map(parse),
  };
}

/** The whole item in core's node kinds, in the item page's order: the
 * italic type and rarity line, tier, subtype, value and weight, the stats
 * lines, then the text. For embedding. */
export function itemToBlocks(view: ItemView): Block[] {
  const doc = toItemDoc(view);
  const line = (children: Inline[]): Block[] =>
    children.length ? [{ kind: 'paragraph', children }] : [];
  return [
    ...line(
      doc.typeRarity.length ? [{ kind: 'em', children: doc.typeRarity }] : [],
    ),
    ...line(doc.tier),
    ...line(doc.subtype),
    ...line(doc.costWeight),
    ...doc.stats.flatMap(line),
    ...doc.body,
  ];
}

/**
 * An embed resolver for items (`RenderOptions.embed`, or the `item` entry
 * of `embedResolvers`): the item an embed names, found by name and source
 * in `items` (`resolveItems(…)`'s result, or any list of resolved items),
 * or carried inline, laid out by `itemToBlocks`. Null when it can't be
 * found, or for an inline item that still has a `_copy` to resolve.
 */
export function itemEmbed(
  items: Iterable<ResolvedItem | ItemData>,
  opts: ItemViewOptions,
): EmbedResolver {
  const index = recordIndex(items);
  return (node) => {
    if (node.tag !== 'item') return null;
    const it = index.find(node);
    if (!it || it._copy || typeof it.name !== 'string') return null;
    try {
      return itemToBlocks(
        toItemView({ ...it, source: it.source ?? node.source ?? '' }, opts),
      );
    } catch {
      // Malformed data (an inline homebrew record): the linked name instead.
      return null;
    }
  };
}
