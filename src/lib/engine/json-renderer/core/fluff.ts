// Generated copy, edits will be replaced.
/**
 * src/core/fluff.ts — a record's fluff (upstream's Info and Images tabs):
 * the lore text and pictures kept in the fluff files (fluff-*.json), or in
 * the record's own `fluff`.
 *
 * `resolveFluffRecords` reads a fluff array as upstream's loader does
 * (`_copy` applied). `fluffIndex` finds them as upstream's page hashes do.
 * `fluffOf` ports Renderer.utils.pGetFluff: the record's own `fluff`
 * (pointing at, or appending, a fluff file's record), else the fluff file's
 * record of the same name and source when the record says it has one
 * (`hasFluff`, `hasFluffImages`), else its version base's. `fluffBlocks`
 * ports the tabs' content; `fluffRecordBlocks` and `fluffEmbed` the
 * compact view a `…Fluff` statblock embed shows. Printers put fluff
 * beneath a record's content (see each type's printers); nothing here
 * reads files.
 */
import { toSingle } from './case.ts';
import type { CopyFinder, Rec } from './copy.ts';
import type { Block } from './doc.ts';
import { propOfTag, type EmbedResolver } from './embed.ts';
import { parseEntries, type EntryContext } from './entries.ts';
import { resolvePageRecords } from './page-records.ts';
import type { Entry, EntryObject } from './types.ts';

/** A record's fluff: what the Info tab (`entries`) and the Images tab
 * (`images`) show. */
export interface Fluff {
  name?: string;
  source?: string;
  type?: string;
  entries?: Entry[];
  images?: Entry[];
  /** Keep a first entry's name even when it repeats the record's. */
  preserveName?: boolean;
}

const low = (v: unknown) => String(v ?? '').toLowerCase();

/** A fluff record's key, as upstream's page hash for its prop: a
 * subclass's by class, class source, short name and source; any other by
 * name and source. */
export function fluffKey(prop: string, rec: Rec): string {
  if (prop === 'subclassFluff')
    return [
      prop,
      rec.className,
      rec.classSource,
      rec.shortName || rec.name,
      rec.source,
    ]
      .map(low)
      .join('|');
  return [prop, rec.name, rec.source].map(low).join('|');
}

/** One fluff array (`monsterFluff`, …), as upstream's loader leaves it:
 * `_copy` applied. `fallback` finds bases in other files (homebrew). */
export function resolveFluffRecords(
  raw: Rec[],
  prop: string,
  opts: { fallback?: CopyFinder<Rec>; onMissing?: 'throw' | 'keep' } = {},
): Rec[] {
  return resolvePageRecords(raw, prop, {
    onMissing: opts.onMissing ?? 'keep',
    ...(opts.fallback ? { fallback: opts.fallback } : {}),
    noVersions: true,
  });
}

export interface FluffIndex {
  /** The fluff record of `prop` a record (or a reference) names. */
  get(prop: string, ref: Rec): Rec | undefined;
}

/** Fluff records by prop and key; the first of equals wins. */
export function fluffIndex(records: Iterable<Rec>): FluffIndex {
  const map = new Map<string, Rec>();
  for (const r of records) {
    const k = fluffKey(String(r.__prop), r);
    if (!map.has(k)) map.set(k, r);
  }
  return { get: (prop, ref) => map.get(fluffKey(prop, ref)) };
}

const copy = <T>(v: T): T => structuredClone(v);
const sourceOf = (e: Rec) =>
  (e.source as string | undefined) ??
  ((e.inherits as Rec | undefined)?.source as string | undefined);

/** Renderer.utils.pGetPredefinedFluff: the record's own `fluff`, its
 * `_<fluffProp>` record's parts over it, its `_append<FluffProp>` record's
 * entries and images after. Null when the record has no `fluff`. */
function predefinedFluff(
  entity: Rec,
  fluffProp: string,
  index: FluffIndex,
): Fluff | null {
  const own = entity.fluff as Rec | undefined;
  if (!own) return null;
  const out: Fluff = {};
  const assign = (from: Rec) => {
    for (const k of ['name', 'type', 'entries', 'images'] as const)
      if (from[k]) (out as Rec)[k] = copy(from[k]);
  };
  assign(own);
  const ref = own[`_${fluffProp}`] as Rec | undefined;
  if (ref) {
    const rec = index.get(fluffProp, ref);
    if (rec) assign(rec);
  }
  const append =
    own[`_append${fluffProp[0].toUpperCase()}${fluffProp.slice(1)}`];
  if (append) {
    const rec = index.get(fluffProp, append as Rec);
    if (rec?.entries)
      out.entries = [...(out.entries ?? []), ...copy(rec.entries as Entry[])];
    if (rec?.images)
      out.images = [...(out.images ?? []), ...copy(rec.images as Entry[])];
  }
  if (out.entries?.length || out.images?.length) {
    out.name = entity.name as string;
    out.source = sourceOf(entity);
  }
  return out;
}

/** Renderer.utils._pGetImplicitFluff: the fluff record of the record's
 * name and source, when it says it has one, else its version base's. */
function implicitFluff(
  entity: Rec,
  fluffProp: string,
  index: FluffIndex,
): Fluff | null {
  const isVersion = !!entity._versionBase_isVersion;
  const baseHas =
    isVersion &&
    !!(entity._versionBase_hasFluff || entity._versionBase_hasFluffImages);
  if (!entity.hasFluff && !entity.hasFluffImages && !baseHas) return null;
  const own = index.get(fluffProp, entity);
  if (own) return copy(own) as Fluff;
  if (baseHas) {
    const base = index.get(fluffProp, {
      ...entity,
      name: entity._versionBase_name,
      source: entity._versionBase_source,
    });
    if (base) return copy(base) as Fluff;
  }
  return null;
}

export interface FluffOptions {
  /** The type's own step after (Renderer.monster.postProcessFluff). */
  postProcess?: (fluff: Fluff) => Fluff;
}

/** Renderer.utils.pGetFluff: the record's fluff, or null. A record whose
 * own `fluff` names nothing found still gets its (empty) own. */
export function fluffOf(
  entity: Rec,
  fluffProp: string,
  index: FluffIndex,
  { postProcess }: FluffOptions = {},
): Fluff | null {
  // A class's legacy `fluff` array is its entries (Renderer.class.pGetFluff).
  const ent = Array.isArray(entity.fluff)
    ? { ...entity, fluff: { entries: entity.fluff } }
    : entity;
  const fluff =
    predefinedFluff(ent, fluffProp, index) ??
    implicitFluff(ent, fluffProp, index);
  if (!fluff) return null;
  return postProcess ? postProcess(fluff) : fluff;
}

const SKIP_TITLE_TYPES = new Set(['entries', 'section']);
const skippable = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(toSingle)
    .join(' ');

/** Renderer.utils._getFluffTabContent_isSkipEntryName: a first `entries`
 * or `section` whose name and the record's contain one another (words made
 * singular) is shown without its name. */
function isSkipName(entityName: string, fluff: Fluff, e: Entry, ix: number) {
  if (fluff.preserveName || ix) return false;
  const o = e as EntryObject;
  if (!entityName || typeof e !== 'object' || !o?.name) return false;
  if (!SKIP_TITLE_TYPES.has(String(o.type))) return false;
  const a = skippable(String(o.name));
  const b = skippable(entityName);
  return a.includes(b) || b.includes(a);
}

/** The fluff's entries, the first unnamed when it repeats the record's name. */
export const fluffEntries = (entityName: string, fluff: Fluff): Entry[] =>
  (fluff.entries ?? []).map((e, ix) => {
    if (!isSkipName(entityName, fluff, e, ix)) return e;
    const { name: _, ...rest } = e as EntryObject;
    return rest as Entry;
  });

/** Renderer.utils.getFluffTabContent: the Info tab's entries (each at
 * depth 0, the first unnamed when it repeats the record's name) and the
 * Images tab's pictures. */
export function fluffBlocks(
  entityName: string,
  fluff: Fluff,
  ctx: EntryContext = {},
): { entries: Block[]; images: Block[] } {
  const entries = fluffEntries(entityName, fluff).flatMap((e) =>
    parseEntries(e, 0, ctx),
  );
  const images = (fluff.images ?? []).flatMap((e) => parseEntries(e, 0, ctx));
  return { entries, images };
}

/** Renderer.hover.getCompactRenderedFluffString: a fluff record's entries,
 * each at depth 0; with `isSkipRootName` the first unnamed and all of them
 * as one `{entries}`. Images aren't shown. */
export function fluffRecordBlocks(
  rec: Fluff,
  { isSkipRootName = false }: { isSkipRootName?: boolean } = {},
  ctx: EntryContext = {},
): Block[] {
  if (!rec.entries) return [];
  if (!isSkipRootName)
    return rec.entries.flatMap((e) => parseEntries(e, 0, ctx));
  const list = copy(rec.entries);
  const first = list[0] as EntryObject | undefined;
  if (first && typeof first === 'object') delete first.name;
  return parseEntries({ type: 'entries', entries: list }, 0, ctx);
}

/** Embeds of fluff records (`"prop": "monsterFluff"`), by the embed's
 * prop, name and source (a subclass's by its class and short name too). */
export function fluffEmbed(
  index: FluffIndex,
  ctx: EntryContext = {},
): EmbedResolver {
  return (node) => {
    const prop = node.prop ?? propOfTag(node.tag);
    if (!prop.endsWith('Fluff')) return null;
    const rec = index.get(prop, {
      name: node.name,
      source: node.source,
      ...node.keys,
    });
    if (!rec) return null;
    return fluffRecordBlocks(
      rec as Fluff,
      { isSkipRootName: !!node.compact?.isSkipRootName },
      ctx,
    );
  };
}
