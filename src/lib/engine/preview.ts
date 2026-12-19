/**
 * engine/preview.ts — one entity, rendered every way the manager can show it.
 *
 * The JSON renderer's host API (json-renderer/api: `resolveFile`,
 * `renderRecord`) gives each type it knows its card plus the Markdown,
 * Discord and plain-text outputs; this file only picks the entity out of its
 * file and asks for each output the manager shows. Any other type, and a
 * bare entry, gets the same outputs from the generic entries card. Keyed by
 * the brew file's array ("magicvariant", "subclass"), not the manager's
 * entity type, which files class features under feats. Pure, so the browser
 * and the server agree.
 *
 * The entity is resolved with the rest of its file, as the site's loader
 * does, so versions, subraces and class features come out as the site
 * builds them. `_copy` is the caller's: the Parser resolves it on the server
 * before previewing.
 *
 * engine/json-renderer/ is a synced copy: `npm run renderer:sync` refreshes it.
 */
import './renderer-facts.ts';
import { siteHref } from './json-renderer/core/links.ts';
import {
  embedLength,
  type DiscordEmbed,
} from './json-renderer/core/print/discord.ts';
import type { Edition } from './json-renderer/core/sources.ts';
import type { EmbedResolver } from './json-renderer/core/embed.ts';
import { fileEmbeds } from './json-renderer/embeds/index.ts';
import { filesFinder } from './json-renderer/core/page-records.ts';
import { resolveFluffRecords } from './json-renderer/fluff/index.ts';
import type { Excluded, ItemLookupData } from './json-renderer/item/index.ts';
import type { SpellStyle } from './json-renderer/spell/index.ts';
import { subraceName } from './json-renderer/race/index.ts';
import {
  bookToHtml,
  resolveBooks,
  toBookDoc,
  type BookFile,
} from './json-renderer/adventurebook/index.ts';
import { HASHES } from './json-renderer/class/resolve.ts';
import {
  RECORD_PROPS,
  renderEntry,
  renderRecord,
  resolveFile,
  type RecordRenderOptions,
} from './json-renderer/api/index.ts';

export type { DiscordEmbed, Edition, ItemLookupData, SpellStyle };
export {
  blocklistExcluded,
  type BlocklistRule,
} from './json-renderer/item/index.ts';
export type { Excluded };

/** Upstream's display style: 'one' (2024, its default) or 'classic'. Every
 * type the renderer knows takes the same two. */
export type PreviewStyle = SpellStyle;

/** Every output for one entity, from the JSON renderer. */
export interface RichPreview {
  /** The brew array it was rendered as ("spell", "magicvariant", …), or
   * "entry" for the generic entries card. */
  type: string;
  /** The card: our own markup, styled by json-renderer/core/print/card.css and
   * its type's stylesheet. Its references link to site paths relative to the
   * site's root ("spells.html#fireball_xphb"), for the caller to open. */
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
  style?: PreviewStyle;
  /** The file's `_meta.edition`, for sources upstream doesn't know. */
  edition?: Edition;
  /** The public site, for links in what's copied (the card's HTML, the
   * Discord outputs), which leaves this machine. Empty: no links. */
  siteBase?: string;
  /** The brew file the entity sits in. A class takes its features from it,
   * a subclass its class, a subrace its race, a creature its legendary
   * group, a feat or optional feature the file's own categories. */
  doc?: Record<string, unknown>;
  /** The site's item tables (data/items-base.json), which name an item's
   * type and properties. Without them an item shows their codes. */
  itemData?: ItemLookupData;
  /** The blocklist (the site's, or the manager's content-blocklist.json
   * through `blocklistExcluded`): a generic variant's "Base items" list
   * leaves out what it hides. Default: nothing hidden. */
  excluded?: Excluded;
  /** The site data files `doc` needs (json-renderer/api siteDataPaths),
   * as loaded: embeds of official records show from them, and creatures
   * copy with the site's templates. */
  siteFiles?: Record<string, unknown>[];
  /** What `statblock` entries show. Default: the records of `doc` itself
   * and of `siteFiles` (json-renderer/embeds); others print "See Name.". */
  embed?: EmbedResolver;
  /** The entity's fluff (from `doc`'s fluff arrays) beneath it, in a
   * `record-fluff` section the page can hide. Default true. */
  fluff?: boolean;
  /** Fluff in the Discord outputs too. Default false. */
  discordFluff?: boolean;
}

type Rec = Record<string, unknown>;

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

/** A plain copy. The Parser hands over Svelte $state proxies. Brew data is JSON. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Older brew files' name for magicvariant. */
const ALIASES: Record<string, string> = { variant: 'magicvariant' };

/** Brew arrays the renderer has a card for. */
export const RICH_TYPES: ReadonlySet<string> = new Set([
  ...RECORD_PROPS,
  ...Object.keys(ALIASES),
]);

const FEATURES = new Set(['classFeature', 'subclassFeature']);

/**
 * The file to resolve `e` in: `doc` with `e` as its array's only record
 * (the other records of that array aren't needed and would cost time),
 * except a class or subclass feature, which replaces its own copy among the
 * file's features so the rest still fill in its refs.
 */
function fileFor(prop: string, e: Rec, doc: Rec): Rec {
  // Linked loot tables are one object (source → item → tables), not a list.
  if (prop === 'linkedLootTables') return { ...doc, [prop]: e };
  if (!FEATURES.has(prop)) return { ...doc, [prop]: [e] };
  const hash = HASHES[prop](e);
  const others = (Array.isArray(doc[prop]) ? (doc[prop] as Rec[]) : []).filter(
    (f) => HASHES[prop](f) !== hash,
  );
  return { ...doc, [prop]: [...others, e] };
}

/** `e`'s resolved record among the file's. */
function findResolved(
  prop: string,
  e: Rec,
  records: Rec[],
): Rec | undefined {
  if (FEATURES.has(prop)) {
    const hash = HASHES[prop](e);
    return records.find((r) => HASHES[prop](r) === hash);
  }
  const name =
    prop === 'subrace'
      ? subraceName(String(e.raceName ?? ''), e.name as string)
      : e.name;
  const source = e.source ?? (e.inherits as Rec | undefined)?.source;
  return (
    records.find((r) => r.name === name && r.source === source) ??
    records.find((r) => r.name === name) ??
    (prop === 'subrace' ? undefined : records[0])
  );
}

/**
 * The renderer's outputs for `entity` from brew array `type`, or null when
 * it has no card for that array (or the entity is too broken to read).
 * entityPreview falls back for you.
 */
export function richPreview(
  type: string,
  entity: unknown,
  {
    style = 'one',
    edition,
    siteBase = '',
    doc = {},
    itemData,
    excluded,
    siteFiles = [],
    embed,
    fluff = true,
    discordFluff = false,
  }: PreviewOptions = {},
): RichPreview | null {
  const prop = ALIASES[type] ?? type;
  if (!RECORD_PROPS.has(prop) || !isPreviewable(prop, entity)) return null;
  try {
    const e = plain(entity);
    const lib = resolveFile(fileFor(prop, e, plain(doc)), {
      style,
      edition,
      itemData,
      excluded,
      siteFiles,
    });
    // A subrace comes out among the races.
    const rec = findResolved(
      prop,
      e,
      lib.records(prop === 'subrace' ? 'race' : prop),
    );
    if (!rec) return null;
    return allOutputs(type, rec, siteBase, {
      embed:
        embed ??
        // Site files aren't copied: they're large, and only read.
        fileEmbeds([plain(doc), ...siteFiles], { style, itemData, excluded }),
      fluff,
      discordFluff,
    });
  } catch {
    return null;
  }
}

/**
 * Every output for `entity`: its type's card, else its name and entries on
 * the generic entries card, as the site shows a type it has no page for. A
 * fluff record (monsterFluff, spellFluff, …) shows its pictures after its
 * entries, as the site's Info and Images tabs. Null only when `entity` isn't
 * an object or can't be read at all.
 */
export function entityPreview(
  type: string,
  entity: unknown,
  options: PreviewOptions = {},
): RichPreview | null {
  const rich = richPreview(type, entity, options);
  if (rich || !entity || typeof entity !== 'object') return rich;
  const e = type.endsWith('Fluff')
    ? fluffRecord(type, entity as Rec, options.doc ?? {})
    : (entity as Rec);
  return entryPreview(
    {
      type: 'entries',
      name: typeof e.name === 'string' ? e.name : type,
      entries: [...asList(e.entries), ...asList(e.images)],
    },
    options,
  );
}

const asList = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** A fluff record with its `_copy` applied (from the file's own fluff array). */
function fluffRecord(prop: string, e: Rec, doc: Rec): Rec {
  const [rec] = resolveFluffRecords([plain(e)], prop, {
    fallback: filesFinder(prop, [plain(doc)]),
  });
  return (rec as Rec | undefined) ?? e;
}

/**
 * The renderer's outputs for a bare entry (the Parser's entry mode, no
 * record around it), or null when it can't read it. `type` is "entry".
 */
export function entryPreview(
  entry: unknown,
  {
    style = 'one',
    siteBase = '',
  }: Pick<PreviewOptions, 'style' | 'siteBase'> = {},
): RichPreview | null {
  if (
    entry === null ||
    (typeof entry !== 'object' && typeof entry !== 'string')
  )
    return null;
  try {
    const at = (href: RecordRenderOptions['href']) => ({
      style,
      headingLevel: 3 as const,
      href,
    });
    const local = at(siteHref());
    const shared = at(siteBase ? siteHref(siteBase) : undefined);
    const embed = renderEntry(entry, 'discordEmbed', shared) as DiscordEmbed;
    return {
      type: 'entry',
      html: renderEntry(entry, 'html', local) as string,
      shareHtml: renderEntry(entry, 'html', shared) as string,
      markdown: renderEntry(entry, 'obsidian', at(undefined)) as string,
      discord: renderEntry(entry, 'discord', shared) as string,
      embed,
      embedLength: embedLength(embed),
      text: renderEntry(entry, 'text', at(undefined)) as string,
    };
  } catch {
    return null;
  }
}

/** Every output, linked as each place it goes needs. */
function allOutputs(
  type: string,
  rec: Rec,
  siteBase: string,
  {
    embed,
    fluff,
    discordFluff,
  }: { embed: EmbedResolver; fluff: boolean; discordFluff: boolean },
): RichPreview | null {
  // The preview sits under the manager's own headings.
  const base = { headingLevel: 3, embed } as const;
  const shared = {
    ...base,
    href: siteBase ? siteHref(siteBase) : undefined,
  };
  const html = renderRecord(rec, 'html', { ...base, href: siteHref(), fluff });
  if (html == null) return null;
  const embedOut = renderRecord(rec, 'discordEmbed', {
    ...shared,
    fluff: discordFluff,
    schoolColor: (s) => SCHOOL_COLORS[s],
  })!;
  return {
    type,
    html,
    shareHtml: renderRecord(rec, 'html', { ...shared, fluff })!,
    // Obsidian links to notes, not the site.
    markdown: renderRecord(rec, 'obsidian', { ...base, fluff })!,
    discord: renderRecord(rec, 'discord', { ...shared, fluff: discordFluff })!,
    embed: embedOut,
    embedLength: embedLength(embedOut),
    text: renderRecord(rec, 'text', { ...base, fluff })!,
  };
}

/**
 * Enough of a record to preview: a name and source (isNamed), except a
 * book's or adventure's text (an id), a CR calculator feature (a name: they
 * have no source) and linked loot tables (one object of sources).
 */
function isPreviewable(prop: string, v: unknown): v is Rec {
  if (!v || typeof v !== 'object') return false;
  const o = v as Rec;
  if (prop === 'bookData' || prop === 'adventureData')
    return typeof o.id === 'string';
  if (prop === 'monsterfeatures') return typeof o.name === 'string';
  if (prop === 'linkedLootTables') return !Array.isArray(v);
  return isNamed(v);
}

/** A name, and a source of its own or (a generic variant's) in `inherits`. */
function isNamed(v: unknown): v is Rec & { name: string } {
  if (!v || typeof v !== 'object') return false;
  const o = v as Rec;
  const source = o.source ?? (o.inherits as Rec | undefined)?.source;
  return typeof o.name === 'string' && typeof source === 'string';
}

/**
 * A file's books and adventures as one card's HTML, the way the site reads
 * them, for a page that shows the whole text. Empty when it has none, or
 * when they can't be read.
 */
export function booksHtml(
  doc: Record<string, unknown>,
  { style = 'one' }: Pick<PreviewOptions, 'style'> = {},
): string {
  try {
    const file = plain(doc);
    const { embed } = resolveFile(file, { style });
    return resolveBooks([file as BookFile])
      .map((book) =>
        bookToHtml(toBookDoc(book, { style }), {
          embed,
          href: siteHref(),
          headingLevel: 2,
        }),
      )
      .join('');
  } catch {
    return '';
  }
}
