// Generated copy, edits will be replaced.
/**
 * src/creature/resolve.ts — raw bestiary data into the records the bestiary
 * page works from: `_copy` applied (with templates, `<$variables$>` and the
 * creature mod modes, src/core/copy.ts), `_versions` and `_version` variants
 * added as records of their own, and legendary groups resolved the same way.
 *
 * The records are what upstream's loader leaves, flags and all: js/utils.js
 * DataUtil.monster (`_MERGE_REQUIRES_PRESERVE`, getVersions,
 * _getAdditionalVersionsData), DataUtil.generic (getVersions, _getVersion)
 * and js/utils-dataloader's cache, which adds each record then its versions
 * and keeps one record per name and source. Plain data in and out; the
 * inputs are never changed, and no two records share an object.
 *
 * Where upstream differs:
 * - A `_copy` finds its base among all the files given, where upstream looks
 *   only in the files `_meta.dependencies` names and the file itself. No
 *   site record depends on that difference.
 * - Homebrew: a `_copy` finds its base in the file, then the site; one it
 *   can't find stays as written (upstream: the same, unless the file's
 *   `_meta` says otherwise). Templates are the site's, then the file's.
 */
import {
  copyFinder,
  deepCopy,
  resolveCopy,
  type CopyFinder,
  type CopyOptions,
  type Rec,
} from '../core/copy.ts';
import type { Audit } from '../core/audit.ts';
import {
  genericHash,
  getVersions as coreGetVersions,
} from '../core/versions.ts';
import { shortName } from './format.ts';

export type ResolvedCreature = Rec & {
  name: string;
  source: string;
  /** "monster" */
  __prop: string;
  _isCopy?: true;
  /** The templates its `_copy` applied. */
  _copy_templates?: { name: string; source: string }[];
  /** A version ("Balor (Variant)") of the record named below. */
  _versionBase_isVersion?: true;
  _versionBase_name?: string;
  _versionBase_source?: string;
  /** Upstream's page hash of the base record, "balor_mm". */
  _versionBase_hash?: string;
  _versionBase_hasToken?: boolean;
  _versionBase_hasFluff?: boolean;
  _versionBase_hasFluffImages?: boolean;
};

export type ResolvedLegendaryGroup = ResolvedCreature;

/** data/bestiary/template.json */
export interface CreatureTemplates {
  monsterTemplate: Rec[];
  legendaryGroupTemplate: Rec[];
}

export interface SiteCreatureData {
  /** The bestiary files, in index.json order (data/bestiary/index.json:
   * source → file). */
  files: Record<string, { monster?: Rec[] }>;
  templates: CreatureTemplates;
  /** data/bestiary/legendarygroups.json `legendaryGroup` */
  legendaryGroups: Rec[];
}

/** One homebrew file's creature arrays. */
export interface BrewCreatureData extends Partial<CreatureTemplates> {
  monster?: Rec[];
  legendaryGroup?: Rec[];
}

export interface ResolvedCreatures {
  creatures: ResolvedCreature[];
  /** Every legendary group, versions included. */
  legendaryGroups: ResolvedLegendaryGroup[];
  /** The group a creature's `legendaryGroup` names, as upstream's
   * DataUtil.monster.getLegendaryGroup finds it. */
  legendaryGroup(ref: {
    name: string;
    source: string;
  }): ResolvedLegendaryGroup | undefined;
}

/** Fields a creature's `_copy` takes from its base only when `_preserve`
 * names them (DataUtil.monster._MERGE_REQUIRES_PRESERVE). */
export const CREATURE_COPY_PRESERVE = [
  'legendaryGroup',
  'environment',
  'soundClip',
  'altArt',
  'variant',
  'dragonCastingColor',
  'familiar',
];

/** Upstream's page hash (UrlUtil.URL_TO_HASH_GENERIC): "adult%20red%20dragon_mm". */
export const creatureHash = genericHash;

const short = (rec: Rec, isTitleCase: boolean) =>
  shortName(rec as Parameters<typeof shortName>[0], { isTitleCase });

export interface CreatureResolveOptions {
  /** Notes where the result differs from upstream's (src/core/audit.ts). */
  audit?: Audit;
}

/** The site's creatures, in upstream's order: each file's records, each
 * followed by its versions. */
export function resolveCreatures(
  data: SiteCreatureData,
  opts: CreatureResolveOptions = {},
): ResolvedCreatures {
  const templates = resolveTemplates(data.templates);
  const groups = resolveGroups(
    data.legendaryGroups,
    undefined,
    templates.legendaryGroupTemplate,
    'throw',
    opts.audit,
  );
  const creatures = resolveList(
    'monster',
    Object.values(data.files).flatMap((f) => f.monster ?? []),
    undefined,
    templates.monsterTemplate,
    'throw',
    true,
    opts.audit,
  );
  return result(creatures, groups);
}

export interface BrewResolveOptions extends CreatureResolveOptions {
  /** The site's records, templates and legendary groups. */
  site?: SiteCreatureData;
  /** Other homebrew files the file's `_copy`s may name (its
   * `_meta.dependencies`), looked in before the site. */
  dependencies?: BrewCreatureData[];
}

/** One homebrew file's creatures (and its legendary groups), with the
 * site's records, templates and legendary groups to draw on. */
export function resolveBrewCreatures(
  brew: BrewCreatureData,
  opts: BrewResolveOptions = {},
): ResolvedCreatures {
  const { site, dependencies = [], audit } = opts;
  const siteTemplates = site && resolveTemplates(site.templates);
  const brewTemplates = resolveTemplates(
    {
      monsterTemplate: brew.monsterTemplate ?? [],
      legendaryGroupTemplate: brew.legendaryGroupTemplate ?? [],
    },
    'keep',
  );
  const templates = (k: keyof CreatureTemplates) => [
    ...(siteTemplates?.[k] ?? []),
    ...brewTemplates[k],
  ];
  const siteFind = copyFinder<Rec>({
    monster: [
      ...dependencies.flatMap((d) => d.monster ?? []),
      ...Object.values(site?.files ?? {}).flatMap((f) => f.monster ?? []),
    ],
    legendaryGroup: [
      ...dependencies.flatMap((d) => d.legendaryGroup ?? []),
      ...(site?.legendaryGroups ?? []),
    ],
  });
  const siteGroups = site
    ? resolveGroups(
        site.legendaryGroups,
        undefined,
        siteTemplates!.legendaryGroupTemplate,
        'throw',
      )
    : [];
  const groups = resolveGroups(
    brew.legendaryGroup ?? [],
    siteFind,
    templates('legendaryGroupTemplate'),
    'keep',
    audit,
  );
  const creatures = resolveList(
    'monster',
    brew.monster ?? [],
    siteFind,
    templates('monsterTemplate'),
    'keep',
    true,
    audit,
  );
  // A creature may name a group in another file, as upstream finds any
  // loaded group; those are resolved on first use.
  let depGroups: Map<string, ResolvedLegendaryGroup> | undefined;
  const fromDependencies = (ref: { name: string; source: string }) =>
    (depGroups ??= new Map(
      resolveGroups(
        dependencies.flatMap((d) => d.legendaryGroup ?? []),
        siteFind,
        templates('legendaryGroupTemplate'),
        'keep',
      ).map((g) => [creatureHash(g), g]),
    )).get(creatureHash(ref));
  // The homebrew's groups win over the site's of the same name and source.
  return result(
    creatures,
    dedupe([...siteGroups, ...groups]),
    groups,
    fromDependencies,
  );
}

function result(
  creatures: ResolvedCreature[],
  allGroups: ResolvedLegendaryGroup[],
  ownGroups = allGroups,
  fallback?: (ref: {
    name: string;
    source: string;
  }) => ResolvedLegendaryGroup | undefined,
): ResolvedCreatures {
  const byHash = new Map(allGroups.map((g) => [creatureHash(g), g]));
  return {
    creatures,
    legendaryGroups: ownGroups,
    legendaryGroup: (ref) =>
      ref?.name && ref.source
        ? (byHash.get(creatureHash(ref)) ?? fallback?.(ref))
        : undefined,
  };
}

// --- Loading -----------------------------------------------------------------

/** The templates, their own `_copy`s applied (template.json copies within
 * itself: one race template is another with a different type). */
function resolveTemplates(
  raw: CreatureTemplates,
  onMissing: 'throw' | 'keep' = 'throw',
): CreatureTemplates {
  const one = (prop: keyof CreatureTemplates) =>
    resolveList(prop, raw[prop], undefined, [], onMissing, false);
  return {
    monsterTemplate: one('monsterTemplate'),
    legendaryGroupTemplate: one('legendaryGroupTemplate'),
  };
}

function resolveGroups(
  raw: Rec[],
  fallback: CopyFinder<Rec> | undefined,
  templates: Rec[],
  onMissing: 'throw' | 'keep',
  audit?: Audit,
): ResolvedLegendaryGroup[] {
  return resolveList(
    'legendaryGroup',
    raw,
    fallback,
    templates,
    onMissing,
    true,
    audit,
  );
}

/** Copies of `raw` tagged with `__prop`, `_copy` applied (the base found in
 * the list, else in `fallback`), each followed by its versions, one record
 * per name and source (a later one replaces an earlier in its place). */
function resolveList(
  prop: string,
  raw: Rec[],
  fallback: CopyFinder<Rec> | undefined,
  templates: Rec[],
  onMissing: 'throw' | 'keep',
  withVersions = true,
  audit?: Audit,
): ResolvedCreature[] {
  const list = raw.map((rec) => ({ ...rec, __prop: prop }));
  const own = copyFinder<Rec>({ [prop]: list });
  const find: CopyFinder<Rec> = (n, s, p) =>
    own(n, s, p) ?? fallback?.(n, s, p);
  const opts: CopyOptions = {
    prop,
    preserve: prop === 'monster' ? CREATURE_COPY_PRESERVE : [],
    onMissing,
    templates,
    shortName: short,
    audit,
  };
  const out: ResolvedCreature[] = [];
  for (const rec of list) {
    const resolved = deepCopy(resolveCopy(rec, find, opts)) as ResolvedCreature;
    out.push(resolved);
    if (withVersions) out.push(...getVersions(resolved, opts));
  }
  return dedupe(out);
}

function dedupe<T extends Rec>(list: T[]): T[] {
  const byHash = new Map<string, T>();
  for (const rec of list) byHash.set(creatureHash(rec), rec);
  return [...byHash.values()];
}

// --- Versions ----------------------------------------------------------------

/** Upstream's DataUtil.monster.getVersions: each `_versions` entry (an
 * `_abstract` one once per `_implementations` entry, its `{{variables}}`
 * filled in), then each variant with a `_version` — all copies of the
 * parent with every field preserved (src/core/versions.ts). */
export function getVersions(
  parent: ResolvedCreature,
  opts: CopyOptions = {},
): ResolvedCreature[] {
  return coreGetVersions(parent, {
    ...opts,
    hash: creatureHash,
    more: parent.__prop === 'monster' ? variantVersions : undefined,
  });
}

/** DataUtil.monster._getAdditionalVersionsData: a variant with a `_version`
 * becomes a version that adds the variant (`addAs`, e.g. as an action) or
 * its named entries (`addHeadersAs`) to the parent. */
function variantVersions(mon: Rec): Rec[] {
  const out: Rec[] = [];
  for (const it of (mon.variant as Rec[] | undefined) ?? []) {
    const meta = it._version as
      | {
          name?: string;
          source?: string;
          addAs?: string;
          addHeadersAs?: string;
        }
      | undefined;
    if (!meta) continue;
    const ver: Rec = {
      name: meta.name || it.name,
      source: meta.source || it.source || mon.source,
      variant: null,
    };
    const cpy = deepCopy(it);
    if (meta.addAs) {
      for (const k of ['_version', 'type', 'source', 'page']) delete cpy[k];
      ver._mod = { [meta.addAs]: { mode: 'appendArr', items: cpy } };
    } else if (meta.addHeadersAs) {
      const items = (cpy.entries as Rec[]).filter((e) => e.name && e.entries);
      for (const e of items) {
        delete e.type;
        delete e.source;
      }
      ver._mod = { [meta.addHeadersAs]: { mode: 'appendArr', items } };
    } else continue;
    out.push(ver);
  }
  return out;
}
