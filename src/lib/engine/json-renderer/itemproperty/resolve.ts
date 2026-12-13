// Generated copy, edits will be replaced.
/**
 * src/itemproperty/resolve.ts — items-base.json's item properties as the
 * records `{@itemProperty}` hovers work from: `_copy` applied (a `_copy`
 * names its base by abbreviation and source), `__prop` set, as upstream's
 * loader leaves them. Homebrew: a base is found in the file, its
 * dependencies, then the site.
 */
import type { Audit } from '../core/audit.ts';
import { resolveCopy, type Rec } from '../core/copy.ts';

export type ResolvedItemProperty = Rec & {
  abbreviation: string;
  source: string;
  __prop: 'itemProperty';
};

/** data/items-base.json, or any file with an `itemProperty` array. */
export interface ItemPropertyFile {
  itemProperty?: Rec[];
  _meta?: Rec;
}

export interface ItemPropertyResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewItemPropertyOptions extends ItemPropertyResolveOptions {
  /** The site's file (data/items-base.json), for `_copy` bases. */
  site?: ItemPropertyFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ItemPropertyFile[];
}

/** "abbreviation|source", lower case; the source defaults to PHB. */
export const itemPropertyKey = (abv: unknown, source: unknown) =>
  `${String(abv ?? '')}|${String(source ?? 'PHB')}`.toLowerCase();

function resolveList(
  own: Rec[],
  others: ItemPropertyFile[],
  audit?: Audit,
): ResolvedItemProperty[] {
  const list: Rec[] = own.map((e) => ({ ...e, __prop: 'itemProperty' }));
  const byKey = new Map<string, Rec>();
  for (const e of [...list, ...others.flatMap((f) => f.itemProperty ?? [])]) {
    const k = itemPropertyKey(e.abbreviation, e.source);
    if (!byKey.has(k)) byKey.set(k, e);
  }
  return list.map((e) => {
    const meta = e._copy as { abbreviation?: string } | undefined;
    const rec = meta
      ? { ...e, _copy: { ...meta, name: meta.abbreviation } }
      : e;
    const out = resolveCopy(
      rec,
      (abv, source) => byKey.get(itemPropertyKey(abv, source)),
      { prop: 'itemProperty', onMissing: 'keep', audit },
    );
    return structuredClone(out) as ResolvedItemProperty;
  });
}

/** The site's item properties, in file order. */
export const resolveItemProperties = (
  data: ItemPropertyFile,
  opts: ItemPropertyResolveOptions = {},
): ResolvedItemProperty[] =>
  resolveList(data.itemProperty ?? [], [], opts.audit);

/** One homebrew file's item properties. */
export const resolveBrewItemProperties = (
  brew: ItemPropertyFile,
  opts: BrewItemPropertyOptions = {},
): ResolvedItemProperty[] =>
  resolveList(
    brew.itemProperty ?? [],
    [...(opts.dependencies ?? []), opts.site ?? {}],
    opts.audit,
  );
