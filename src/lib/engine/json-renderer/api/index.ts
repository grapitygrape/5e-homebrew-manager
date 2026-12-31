// Generated copy, edits will be replaced.
/**
 * src/api — what a host calls (decision 35): `resolveFile` turns a homebrew
 * (or site) file into every type's records, resolved as the site's loader
 * does, and `renderRecord` prints any of them in any format. The manager's
 * preview, a Discord bot, a website and the Foundry export all go through
 * these two, so they show the same records the same way.
 *
 *   const lib = resolveFile(file, { style: 'one' });
 *   const dreg = lib.find('monster', { name: 'Goblin', source: 'MM' });
 *   renderRecord(dreg, 'html', { href });       // the card
 *   renderRecord(dreg, 'discordEmbed');         // a Discord embed
 *
 * A `_copy` finds its base in the file, then its dependencies, then the
 * site files the host loaded (`siteDataPaths` names those it needs); one
 * found nowhere is kept as written.
 */
import type { RenderOptions } from '../core/doc.ts';
import type { EmbedResolver } from '../core/embed.ts';
import { filesFinder } from '../core/page-records.ts';
import type { DiscordEmbed, DiscordOptions } from '../core/print/discord.ts';
import type { MarkdownOptions } from '../core/print/markdown.ts';
import { addBrewSources, type Edition } from '../core/sources.ts';
import type { Entry } from '../core/types.ts';
import { fileEmbeds } from '../embeds/index.ts';
import {
  fluffIndex,
  recordFluff,
  resolveFluffRecords,
  withFluffHtml,
  withFluffMarkdown,
  withFluffText,
  type Fluff,
} from '../fluff/index.ts';
import type { Excluded, ItemLookupData } from '../item/index.ts';
import { resolveBrewLegendaryGroups } from '../legendarygroup/index.ts';
import { escapeHtml } from '../core/print/html.ts';
import { foundryBlocks } from '../core/print/foundry.ts';
import { parseEntries } from '../core/entries.ts';
import {
  BOOK_PROPS,
  bookToHtml,
  bookToMarkdown,
  bookToText,
  resolveBooks,
  toBookDoc,
  type BookFile,
} from '../adventurebook/index.ts';
import {
  TYPE_OF,
  TYPES,
  entryOutputs,
  list,
  plain,
  type FailedRecord,
  type Outputs,
  type Rec,
  type Style,
  type TypeContext,
} from './types.ts';

export { TYPES, TYPE_OF } from './types.ts';
export { SITE_INDEX_PATHS, embedRefs, siteDataPaths } from './site.ts';
export type { FailedRecord, Rec, Style } from './types.ts';

/** Brew arrays the API has a card for. */
export const RECORD_PROPS: ReadonlySet<string> = new Set(TYPE_OF.keys());

export interface FileOptions {
  /** Upstream's display style. Default 'one'. */
  style?: Style;
  /** The file's `_meta.edition`, for sources upstream doesn't know. */
  edition?: Edition;
  /** The site's items-base tables (data/items-base.json): an item names its
   * type and properties from them. Without them it shows their codes. */
  itemData?: ItemLookupData;
  /** The host's blocklist (upstream's ExcludeUtil.isExcluded): a generic
   * variant's base items leave out what it hides. Default: nothing. */
  excluded?: Excluded;
  /** Other homebrew files this one builds on (its `_meta.dependencies`),
   * whose records its embeds may show. */
  dependencies?: unknown[];
  /** The site's data files it needs (`siteDataPaths`), loaded by the
   * host: the records its embeds name show in place, as on the site, and
   * its creatures' copies apply the site's templates. */
  siteFiles?: unknown[];
}

export interface ResolvedFile {
  /** Every record of `prop`'s type in the file, resolved (each with
   * `__prop`). Resolved on first use. */
  records(prop: string): Rec[];
  /** The record of `prop`'s type with this name and source (the first of
   * equals), as `renderRecord` takes it. */
  find(prop: string, ref: { name: string; source?: string }): Rec | undefined;
  /** The records of `prop`'s type that couldn't be resolved, so aren't among
   * `records`: a subrace whose fields can't be merged with its race's, or
   * the type itself when none can be read. One whose `_copy` can't be
   * applied is among them, as written (`copyProblem` says why). */
  failed(prop: string): FailedRecord[];
  /** What `statblock` entries show: the file's own records, then its
   * dependencies' and the site files'. */
  embed: EmbedResolver;
}

interface Held {
  ctx: TypeContext;
  outputs: () => Outputs | null;
  embed: EmbedResolver;
}

/** Each resolved record's type and file, for `renderRecord`. */
const HELD = new WeakMap<object, Held>();

/** A file's records by type, resolved as the site's loader does. */
export function resolveFile(
  file: unknown,
  {
    style = 'one',
    edition,
    itemData,
    excluded,
    dependencies = [],
    siteFiles = [],
  }: FileOptions = {},
): ResolvedFile {
  const doc = plain((file ?? {}) as Rec);
  // Read, never changed (the resolvers copy what they change), so a host
  // can cache them; not copied here, as site files are large.
  const others = [...dependencies, ...siteFiles] as Rec[];
  // Source lines name a brew's books in full, so learn the names it gives.
  for (const f of [doc, ...(dependencies as Rec[])])
    addBrewSources((f?._meta as Rec | undefined)?.sources);
  const ctx: TypeContext = {
    style,
    edition,
    file: doc,
    itemData,
    excluded,
    others,
    siteFiles: siteFiles as Rec[],
  };
  const embed = fileEmbeds([doc, ...others], { style, itemData, excluded });
  const byType = new Map<object, Rec[]>();
  const left = new Map<object, FailedRecord[]>();
  const records = (prop: string): Rec[] => {
    const def = TYPE_OF.get(prop);
    if (!def) return [];
    let all = byType.get(def);
    if (!all) {
      try {
        const failed: FailedRecord[] = [];
        all = def.resolve({ ...ctx, failed });
        left.set(def, failed);
      } catch (err) {
        // A file this type's resolver can't read.
        all = [];
        const why = err instanceof Error ? err.message : String(err);
        left.set(def, [
          { name: prop, error: `none of them could be read: ${why}` },
        ]);
      }
      for (const rec of all) {
        let out: Outputs | null | undefined;
        HELD.set(rec, {
          ctx,
          embed,
          outputs: () => (out === undefined ? (out = def.view(rec, ctx)) : out),
        });
      }
      byType.set(def, all);
    }
    return all.filter((r) => r.__prop === prop || def.props.length === 1);
  };
  return {
    records,
    find: (prop, { name, source }) =>
      records(prop).find(
        (r) => r.name === name && (source == null || r.source === source),
      ),
    failed: (prop) => {
      records(prop);
      return left.get(TYPE_OF.get(prop) ?? {}) ?? [];
    },
    embed,
  };
}

export type RecordFormat =
  'html' | 'obsidian' | 'discord' | 'text' | 'discordEmbed';

export interface RecordRenderOptions
  extends RenderOptions, Pick<DiscordOptions, 'tableLabels' | 'linkToSite'> {
  /** The record's fluff (lore and pictures) beneath it, from its file's
   * fluff arrays. Default false. */
  fluff?: boolean;
  /** A spell embed's color by school ("evocation"). */
  schoolColor?: (school: string) => number | undefined;
}

/**
 * A record from `resolveFile`, printed: `html` (the card), `obsidian` or
 * `discord` (Markdown), `text`, or `discordEmbed` (an embed object). Null
 * for a record that didn't come from `resolveFile`, or one its type can't
 * lay out.
 */
export function renderRecord(
  rec: Rec,
  format: 'discordEmbed',
  opts?: RecordRenderOptions,
): DiscordEmbed | null;
export function renderRecord(
  rec: Rec,
  format: Exclude<RecordFormat, 'discordEmbed'>,
  opts?: RecordRenderOptions,
): string | null;
export function renderRecord(
  rec: Rec,
  format: RecordFormat,
  opts: RecordRenderOptions = {},
): string | DiscordEmbed | null {
  const held = HELD.get(rec);
  const out = held?.outputs();
  if (!held || !out) return null;
  const { fluff: withFluff, schoolColor, ...rest } = opts;
  const o: RenderOptions = { embed: held.embed, ...rest };
  const fluff = withFluff ? fileFluff(held.ctx, rec) : null;
  return print(out, format, o, {
    name: String(rec.name ?? ''),
    fluff,
    schoolColor,
  });
}

/** Entries with no record around them (the generic entries card), or
 * as a Foundry (dnd5e) description (`foundry`, src/core/print/foundry.ts). */
export function renderEntry(
  entry: unknown,
  format: 'foundry',
  opts?: { style?: Style },
): string;
export function renderEntry(
  entry: unknown,
  format: RecordFormat,
  opts?: RenderOptions & { style?: Style },
): string | DiscordEmbed;
export function renderEntry(
  entry: unknown,
  format: RecordFormat | 'foundry',
  opts: RenderOptions & { style?: Style } = {},
): string | DiscordEmbed {
  const { style = 'one', ...rest } = opts;
  if (format === 'foundry')
    return foundryBlocks(
      entry == null ? [] : parseEntries(plain(entry) as Entry, 0, { style }),
    );
  return print(entryOutputs(plain(entry) as Entry, style), format, rest, {
    name: '',
  });
}

function print(
  out: Outputs,
  format: RecordFormat,
  o: RenderOptions & Pick<DiscordOptions, 'tableLabels' | 'linkToSite'>,
  {
    name,
    fluff = null,
    schoolColor,
  }: {
    name: string;
    fluff?: Fluff | null;
    schoolColor?: RecordRenderOptions['schoolColor'];
  },
): string | DiscordEmbed {
  switch (format) {
    case 'html':
      return withFluffHtml(out.html(o), name, fluff, o);
    case 'obsidian':
    case 'discord': {
      const mo: MarkdownOptions = { ...o, flavor: format };
      return withFluffMarkdown(out.markdown(mo), name, fluff, mo);
    }
    case 'text':
      return withFluffText(out.text(o), name, fluff);
    case 'discordEmbed':
      return out.embed({
        ...o,
        ...(fluff ? { fluff: () => fluff } : {}),
        ...(schoolColor ? ({ schoolColor } as object) : {}),
      });
  }
}

/** The record's fluff from its file's fluff arrays, a creature's with its
 * legendary group's text. */
function fileFluff(ctx: TypeContext, rec: Rec): Fluff | null {
  const prop = `${String(rec.__prop)}Fluff`;
  const records = resolveFluffRecords(plain(list(ctx.file, prop)), prop, {
    fallback: filesFinder(prop, [ctx.file]),
  });
  const groups =
    rec.__prop === 'monster'
      ? resolveBrewLegendaryGroups({
          legendaryGroup: plain(list(ctx.file, 'legendaryGroup')),
        } as never)
      : [];
  return recordFluff(rec, fluffIndex(records), {
    legendaryGroup: (ref) =>
      (groups as Rec[]).find(
        (g) => g.name === ref.name && g.source === ref.source,
      ),
  });
}

/** Every type the API knows, in the order hosts usually list them. */
export const recordTypes = (): string[] => TYPES.flatMap((t) => [...t.props]);

/** A heading for each type's part of a whole-file document. */
const PART_TITLES: Record<string, string> = {
  spell: 'Spells',
  feat: 'Feats',
  background: 'Backgrounds',
  optionalfeature: 'Optional Features',
  race: 'Species',
  monster: 'Creatures',
  item: 'Items',
  class: 'Classes',
  subclass: 'Subclasses',
  classFeature: 'Class Features',
  subclassFeature: 'Subclass Features',
  condition: 'Conditions and Diseases',
  object: 'Objects',
  vehicle: 'Vehicles',
  trap: 'Traps and Hazards',
  deity: 'Deities',
  charoption: 'Character Creation Options',
  cult: 'Cults and Boons',
  table: 'Tables',
  language: 'Languages',
  reward: 'Rewards',
  action: 'Actions',
  recipe: 'Recipes',
  facility: 'Bastion Facilities',
  deck: 'Decks',
  card: 'Cards',
  sense: 'Senses',
  skill: 'Skills',
  itemProperty: 'Item Properties',
  itemMastery: 'Weapon Mastery Properties',
  legendaryGroup: 'Legendary Groups',
  variantrule: 'Variant Rules',
  citation: 'Citations',
  itemType: 'Item Types',
  itemTypeAdditionalEntries: 'Item Type Text',
  itemEntry: 'Item Text Templates',
  encounter: 'Encounter Tables',
  name: 'Name Tables',
  encounterShape: 'Encounter Shapes',
  monsterfeatures: 'CR Calculator Features',
  spellList: 'Spell Lists',
  linkedLootTables: 'Linked Loot Tables',
};

export type FileFormat = Exclude<RecordFormat, 'discordEmbed'>;

export interface FileRenderOptions
  extends FileOptions, Omit<RecordRenderOptions, 'headingLevel'> {
  /** The document's title. Default: the file's first `_meta` source's full
   * name, else "Homebrew". */
  title?: string;
  /** The title's heading level; each type's heading goes one below, its
   * records below that. Default 1. */
  headingLevel?: 1 | 2 | 3 | 4;
}

/**
 * A whole file as one document: its title, then each type's records under
 * a heading of their own (class features and the like left to their
 * classes), and its books and adventures as their documents.
 */
export function renderFile(
  file: unknown,
  format: FileFormat,
  opts: FileRenderOptions = {},
): string {
  const { title: given, headingLevel = 1, ...rest } = opts;
  const lib = resolveFile(file, rest);
  const doc = (file ?? {}) as Rec;
  const sources = ((doc._meta as Rec | undefined)?.sources ?? []) as Rec[];
  const title =
    given ??
    (typeof sources[0]?.full === 'string' ? sources[0].full : 'Homebrew');
  const h = (level: number, text: string) =>
    format === 'html'
      ? `<h${level} class="file-part-title">${escapeHtml(text)}</h${level}>`
      : format === 'text'
        ? text
        : format === 'discord'
          ? `**${text}**`
          : `${'#'.repeat(level)} ${text}`;
  const join = (parts: string[]) =>
    format === 'html' ? parts.join('') : parts.filter(Boolean).join('\n\n');
  const recLevel = Math.min(headingLevel + 2, 6) as 3 | 4 | 5 | 6;
  const parts: string[] = [];
  const seen = new Set<object>();
  for (const def of TYPES) {
    const prop = def.props[0];
    // Features show inside their classes and subclasses; books and
    // adventures print after everything else, below.
    if (prop === 'classFeature' || prop === 'subclassFeature') continue;
    if ((BOOK_PROPS as readonly string[]).includes(prop)) continue;
    // An array with records in it (linked loot tables: an object with keys).
    const has = (v: unknown) =>
      Array.isArray(v)
        ? v.length > 0
        : !!v && typeof v === 'object' && Object.keys(v).length > 0;
    if (!def.props.some((p) => has(doc[p]))) continue;
    const records = def.props
      .flatMap((p) => lib.records(p))
      .filter((r) => !seen.has(r) && (seen.add(r), true));
    const printed = records
      .map((r) => renderRecord(r, format, { ...rest, headingLevel: recLevel }))
      .filter((x): x is string => !!x);
    if (printed.length)
      parts.push(
        format === 'html'
          ? `<section class="file-part file-part-${escapeHtml(prop)}">${h(headingLevel + 1, PART_TITLES[prop] ?? prop)}${printed.join('')}</section>`
          : join([h(headingLevel + 1, PART_TITLES[prop] ?? prop), ...printed]),
      );
  }
  for (const book of resolveBooks([doc as BookFile])) {
    const bd = toBookDoc(book, { style: rest.style });
    const bo = {
      ...rest,
      embed: lib.embed,
      headingLevel: (headingLevel + 1) as 2,
    };
    parts.push(
      format === 'html'
        ? bookToHtml(bd, bo)
        : format === 'text'
          ? bookToText(bd, bo)
          : bookToMarkdown(bd, { ...bo, flavor: format }),
    );
  }
  return format === 'html'
    ? `<article class="file">${h(headingLevel, title)}${parts.join('')}</article>`
    : join([h(headingLevel, title), ...parts]);
}
