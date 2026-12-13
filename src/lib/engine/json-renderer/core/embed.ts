// Generated copy, edits will be replaced.
/**
 * src/core/embed.ts — records shown inside other records' text.
 *
 * A `statblock` entry names a record ("the Psychic Blade item, XPHB"); a
 * `statblockInline` entry carries one. Both read into an `EmbedBlock`
 * (core/doc.ts). Each printer then asks `RenderOptions.embed` for the
 * record's blocks and prints them as an inset titled with its name, or,
 * with nothing to show, a linked "See Name.".
 *
 * Content types supply the blocks (`creatureEmbed` in src/creature/doc.ts);
 * records that are only entries (tables, variant rules) get them from
 * `entriesEmbed` here. `embedResolvers` combines resolvers by tag, and
 * `recordIndex` finds records by name and source in whatever list the
 * caller loaded. Nothing here reads files.
 */
import { resolveCopy, type Rec as CopyRec } from './copy.ts';
import { text, type Block, type EmbedBlock, type RefNode } from './doc.ts';
import { parseEntries } from './entries.ts';
import { LINK_TAGS } from './tag-registry.ts';
import type { Entry, EntryObject } from './types.ts';

/** The reference tag for a data array, as upstream's Parser.getPropTag:
 * "monster" → "creature". Unknown arrays keep their own name. */
export function tagOfProp(prop: string): string {
  if (LINK_TAGS[prop]?.props.includes(prop)) return prop;
  for (const [tag, def] of Object.entries(LINK_TAGS))
    if (def.props.includes(prop)) return tag;
  return prop;
}

/** Tags upstream can't build a page hash for (UrlUtil.getHashBuilder), so
 * its renderer throws on a `statblock` entry naming one without a `hash`. */
const STATBLOCK_TAGS_UPSTREAM_THROWS = new Set(['crochet']);

/** The record a `statblock` entry names, as a tag, when upstream's renderer
 * throws on the entry (src/core/audit.ts `statblock-upstream-throws`); we
 * print its reference. Else undefined. */
export function statblockUpstreamThrowsOn(
  node: EntryObject,
): string | undefined {
  if (node.type !== 'statblock' || node.hash) return undefined;
  const tag =
    (typeof node.tag === 'string' && node.tag) ||
    tagOfProp(typeof node.prop === 'string' ? node.prop : '');
  return STATBLOCK_TAGS_UPSTREAM_THROWS.has(tag)
    ? `{@${tag} ${String(node.name ?? '')}|${String(node.source ?? '')}}`
    : undefined;
}

/** The data array a tag's records live in ("creature" → "monster"). */
export const propOfTag = (tag: string): string =>
  LINK_TAGS[tag]?.props[0] ?? tag;

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** The entry fields besides name and source that pick a record. */
const EMBED_KEYS = ['shortName', 'className', 'classSource', 'set'] as const;

/**
 * A `statblock` or `statblockInline` entry as a block, with upstream's
 * defaults (Renderer.utils.getStatblockEntryMeta): the tag from `prop` when
 * only that is given, the tag's default source, and "Name (Info)" for a
 * fluff record's title.
 */
export function embedFromEntry(node: EntryObject): EmbedBlock {
  const inline = node.type === 'statblockInline';
  const data = inline
    ? ((node.statblockData as Record<string, unknown> | undefined) ?? {})
    : undefined;
  const prop = inline
    ? (str(node.statblockType) ?? '')
    : (str(node.prop) ?? propOfTag(str(node.tag) ?? ''));
  const tag = (!inline && str(node.tag)) || tagOfProp(prop);
  const name = String((inline ? data?.name : node.name) ?? '');
  const source =
    str(inline ? data?.source : node.source) || LINK_TAGS[tag]?.defaultSource;
  const fluff = prop.endsWith('Fluff');
  const shown = inline
    ? str(node.displayName)
    : str(node.displayName) ||
      (fluff && name ? `${name} (Info)` : undefined) ||
      (!name ? str(node.abbreviation) : undefined);
  const title = shown || name;
  const ref: RefNode = {
    kind: 'ref',
    tag,
    name,
    ...(source ? { source } : {}),
    parts: [name, source ?? '', ...(shown ? [shown] : [])],
    children: [text(title)],
  };
  const compact = (
    !inline ? (node.data as Record<string, unknown> | undefined) : undefined
  )?.renderCompact as { isSkipRootName?: boolean } | undefined;
  const keys = Object.fromEntries(
    EMBED_KEYS.filter((k) => !inline && str(node[k])).map((k) => [
      k,
      str(node[k])!,
    ]),
  );
  return {
    kind: 'embed',
    tag,
    ...(prop && prop !== propOfTag(tag) ? { prop } : {}),
    name,
    ...(source ? { source } : {}),
    ...(shown && shown !== name ? { displayName: shown } : {}),
    ...(node.collapsed ? { collapsed: true } : {}),
    ...(data ? { data } : {}),
    ...(Object.keys(keys).length ? { keys } : {}),
    ...(compact?.isSkipRootName ? { compact: { isSkipRootName: true } } : {}),
    ref,
  };
}

/** The title an embed shows. */
export const embedTitle = (node: EmbedBlock): string =>
  node.displayName || node.name;

/** "See Name.", the name linked: an embed with nothing to show. */
export const embedFallback = (node: EmbedBlock): Block => ({
  kind: 'paragraph',
  children: [text('See '), node.ref, text('.')],
});

/** The blocks an embed prints as: its record's, in an inset titled with
 * its name, or `embedFallback`. `content` is what the resolver returned. */
export function embedToBlock(
  node: EmbedBlock,
  content: Block[] | null | undefined,
): Block {
  if (!content?.length) return embedFallback(node);
  return {
    kind: 'section',
    variant: 'inset',
    titleStyle: 'heading',
    title: [node.ref],
    children: content,
  };
}

export type EmbedResolver = (node: EmbedBlock) => Block[] | null;

/** One resolver from several, by the embed's tag: `{ creature: … }`. */
export function embedResolvers(
  byTag: Record<string, EmbedResolver | undefined>,
): EmbedResolver {
  return (node) => byTag[node.tag]?.(node) ?? null;
}

const keyOf = (name: unknown, source: unknown) =>
  `${String(name ?? '').toLowerCase()}|${String(source ?? '').toLowerCase()}`;

export interface RecordIndex<R> {
  /** The record an embed names (its inline record, if it carries one),
   * matched on name and source, ignoring case; the first of equals wins.
   * An inline record's `_copy` is applied from these records, as upstream's
   * page does before showing it; one whose base isn't here keeps its
   * `_copy`. */
  find(node: Pick<EmbedBlock, 'name' | 'source' | 'data'>): R | undefined;
}

/** Records by name and source, for an embed resolver. */
export function recordIndex<R extends { name?: unknown; source?: unknown }>(
  records: Iterable<R>,
): RecordIndex<R> {
  const map = new Map<string, R>();
  for (const r of records) {
    const k = keyOf(r.name, r.source);
    if (!map.has(k)) map.set(k, r);
  }
  const find = (name: unknown, source: unknown) => map.get(keyOf(name, source));
  return {
    find: (node) => {
      const data = node.data as (R & CopyRec) | undefined;
      if (!data) return find(node.name, node.source);
      return data._copy
        ? (resolveCopy(data, (n, src) => find(n, src) as CopyRec | undefined, {
            onMissing: 'keep',
          }) as R)
        : data;
    },
  };
}

type Rec = Record<string, unknown> & { name?: unknown; source?: unknown };

/**
 * An embed resolver for a content type: the record an embed with one of
 * `tags` names, found in `records` (or carried inline), shown as
 * `toBlocks` lays it out (the type's compact view: its page without the
 * name, the source and anything the page alone shows). Null when it can't
 * be found, when an inline record still has a `_copy` to resolve, or when
 * `toBlocks` can't read it (malformed homebrew): the linked name instead.
 */
export function pageEmbed<R extends { name?: unknown; source?: unknown }>(
  tags: string[],
  records: Iterable<R>,
  toBlocks: (rec: R) => Block[],
): EmbedResolver {
  const index = recordIndex(records);
  return (node) => {
    if (!tags.includes(node.tag)) return null;
    const rec = index.find(node) as (R & { _copy?: unknown }) | undefined;
    if (!rec || rec._copy || typeof rec.name !== 'string') return null;
    try {
      return toBlocks({ ...rec, source: rec.source ?? node.source ?? '' });
    } catch {
      return null;
    }
  };
}

// Parser.RULE_TYPE_TO_FULL
const RULE_TYPES: Record<string, string> = {
  C: 'Core',
  O: 'Optional',
  P: 'Prerelease',
  V: 'Variant',
  VO: 'Variant Optional',
  VV: 'Variant Variant',
  U: 'Unknown',
};

/** A record's text as upstream's compact view for its tag shows it, for
 * the tags `entriesEmbed` knows; else undefined. */
function entriesOf(tag: string, rec: Rec): Entry[] | undefined {
  switch (tag) {
    case 'table':
      // Renderer.table: the record is the table (or a `tableGroup`); its
      // name is the title.
      return [
        {
          ...rec,
          type: typeof rec.type === 'string' ? rec.type : 'table',
          name: undefined,
        } as EntryObject,
      ];
    case 'variantrule': {
      // Renderer.variantrule: "Optional Rule" in italics, then the text.
      const entries = Array.isArray(rec.entries)
        ? (rec.entries as Entry[])
        : [];
      const type = typeof rec.ruleType === 'string' ? rec.ruleType : '';
      // The record itself renders, nameless: its `type` (a `section`, an
      // `entries`, or none) sets how deep its named parts are.
      return [
        {
          type: typeof rec.type === 'string' ? rec.type : 'entries',
          entries: type
            ? [`{@i ${RULE_TYPES[type] ?? type} Rule}`, ...entries]
            : entries,
        } as EntryObject,
      ];
    }
    default:
      return undefined;
  }
}

/**
 * An embed resolver for records that are their entries, by tag:
 * `entriesEmbed({ table: tables, variantrule: rules })`. Tables print as
 * the table; variant rules as upstream's compact view (the rule type in
 * italics, then the text). Null for other tags, or a record not found.
 */
export function entriesEmbed(
  byTag: Partial<Record<'table' | 'variantrule', Iterable<Rec>>>,
): EmbedResolver {
  const indexes = new Map(
    Object.entries(byTag).map(([tag, list]) => [tag, recordIndex(list ?? [])]),
  );
  return (node) => {
    const rec = indexes.get(node.tag)?.find(node) as Rec | undefined;
    const entries = rec && !rec._copy ? entriesOf(node.tag, rec) : undefined;
    // Depth 0, as upstream's Renderer#render.
    return entries ? parseEntries(entries, 0) : null;
  };
}
