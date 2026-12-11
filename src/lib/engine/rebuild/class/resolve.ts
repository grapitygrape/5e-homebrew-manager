// Generated copy of 5etools-rebuild src/class/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/class/resolve.ts — raw class data into the records the class page
 * works from: classes and subclasses with their features filled in, and the
 * class and subclass features themselves with every `refClassFeature`,
 * `refSubclassFeature`, `refOptionalfeature` and `refFeat` replaced by what
 * it names.
 *
 * The records are what upstream's loader leaves, flags and all:
 * - js/utils.js DataUtil.class.loadRawJSON: each data/class file through
 *   DataUtil.loadJSON, so `_meta.dependencies` then `_meta.internalCopies`
 *   apply `_copy` (src/core/copy.ts), a subclass or feature found by its
 *   page hash, not its name and source.
 * - js/utils-dataloader/utils-dataloader-dereferencing.js and dereferencer/*:
 *   features with refs dereferenced in up to 25 rounds, each ref taking a
 *   copy of a feature that has none left (or an optional feature or feat);
 *   a feature whose refs never all resolve keeps the rest as written and
 *   comes after the others.
 * - utils-dataloader-dataloader.js DataTypeLoaderCustomClassesSubclass:
 *   each class's and subclass's feature uids unpacked into copies of those
 *   features (`_displayName`, `_displayNameTable`, the gain-subclass flags,
 *   the class's `otherSources`, `header` nesting), by level.
 * - The data loader's cache keeps one record per page hash (a later one
 *   replaces an earlier in its place).
 * - js/classes.js `_addData_addSubclassData` and filter-classes.js
 *   `mutateForFilters`: which subclasses the class page shows for a class
 *   (`subclassesOf`).
 *
 * Plain data in and out; the inputs are never changed, and no two records
 * share an object.
 *
 * Where upstream differs:
 * - Upstream looks a ref up among the features of its own kind that have no
 *   refs left, then in the loader's cache, which is empty for the kind being
 *   loaded and, on a fresh page, for the other kind too. Here a subclass
 *   feature's `refClassFeature` finds the resolved class features (no site
 *   feature has one), and homebrew finds the site's and its dependencies'.
 * - `{#…}` ref strings (none in class data) are left as written, like a ref
 *   that isn't found.
 * - Blocklists (ExcludeUtil) aren't applied.
 * - Class and subclass `_versions` (none in site or homebrew data) use the
 *   generic version code, with a name_source `_versionBase_hash`.
 */
import {
  deepCopy,
  keyedCopyFinder,
  resolveCopy,
  type CopyFinder,
  type Rec,
} from '../core/copy.ts';
import { costEntry } from '../optionalfeature/format.ts';
import { auditRecord, type Audit } from '../core/audit.ts';
import { getVersions } from '../core/versions.ts';
import { ascSortLower } from '../creature/format.ts';

export type ResolvedFeature = Rec & {
  __prop: 'classFeature' | 'subclassFeature';
  type: string;
  name?: string;
  source?: string;
  className: string;
  classSource: string;
  level: number;
  subclassShortName?: string;
  subclassSource?: string;
  /** The uid's display text: the name the page shows. */
  _displayName?: string;
  /** The name the class table shows (`tableDisplayName`). */
  _displayNameTable?: string;
  gainSubclassFeature?: true;
  gainSubclassFeatureHasContent?: true;
  header?: number;
  isClassFeatureVariant?: boolean;
};

export type ResolvedClass = Rec & {
  __prop: 'class';
  name: string;
  source: string;
  /** index = level - 1; a level without features is an empty array. */
  classFeatures: ResolvedFeature[][];
  _isCopy?: true;
};

export type ResolvedSubclass = Rec & {
  __prop: 'subclass';
  name: string;
  shortName: string;
  source: string;
  className: string;
  classSource: string;
  /** One array per level that has features, ascending. */
  subclassFeatures: ResolvedFeature[][];
  _isCopy?: true;
};

/** One data/class file's arrays (or a homebrew file's). */
export interface ClassFile {
  _meta?: Rec;
  class?: Rec[];
  subclass?: Rec[];
  classFeature?: Rec[];
  subclassFeature?: Rec[];
}

export interface SiteClassData {
  /** The data/class files, in index.json order (data/class/index.json:
   * key → file, e.g. "paladin" → class-paladin.json's contents). The keys are
   * what `_meta.dependencies` names. */
  files: Record<string, ClassFile>;
  /** data/optionalfeatures.json `optionalfeature` */
  optionalfeatures: Rec[];
  /** data/feats.json `feat` */
  feats: Rec[];
}

/** The four class arrays, `_copy` applied but nothing else. */
export interface MergedClassData {
  class: Rec[];
  subclass: Rec[];
  classFeature: Rec[];
  subclassFeature: Rec[];
}

export interface ResolvedClasses {
  classes: ResolvedClass[];
  subclasses: ResolvedSubclass[];
  /** Every class feature, refs dereferenced (as upstream's
   * pCacheAndGetAllSite("classFeature")). */
  classFeatures: ResolvedFeature[];
  subclassFeatures: ResolvedFeature[];
  /** The subclasses the class page shows for `cls`, sorted by name, with
   * `source` and `shortName` defaulted (copies). */
  subclassesOf(cls: { name: string; source?: string }): ResolvedSubclass[];
  /** Refs and feature uids not found, as "prop: uid" (upstream's
   * failed-dereference notice). */
  unresolved: string[];
  /** The records after `_copy`, before anything else: what a homebrew
   * `_copy` copies. */
  merged: MergedClassData;
}

/** The site's resolved classes plus what refs can name. */
export type SiteClasses = ResolvedClasses & {
  optionalfeatures: Rec[];
  feats: Rec[];
};

/** A homebrew file: its class arrays and the optional features and feats
 * its refs may name. */
export type BrewClassFile = ClassFile & {
  optionalfeature?: Rec[];
  feat?: Rec[];
};

export interface ClassResolveOptions {
  /** Notes refs and feature uids not found, and `_copy` bases kept missing
   * (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewClassOptions extends ClassResolveOptions {
  /** The site's classes (resolveClasses) with its optional features and
   * feats. */
  site?: SiteClasses;
  /** Other homebrew files the file builds on (its `_meta.dependencies`):
   * looked in before the site. */
  dependencies?: BrewClassFile[];
}

// --- Hashes ------------------------------------------------------------------

/** Upstream's UrlUtil.encodeForHash. */
const enc = (v: unknown) =>
  encodeURIComponent(String(v).toLowerCase()).toLowerCase();
const hashOf = (...parts: unknown[]) => parts.map(enc).join('_');

/** Upstream's page hashes (UrlUtil.URL_TO_HASH_BUILDER), as keys: a class
 * "wizard_phb"; a subclass its class's hash and its short name and source;
 * a class feature its name, class, class source, level and source; a
 * subclass feature adds the subclass short name and source. */
export const HASHES: Record<string, (r: Rec) => string> = {
  class: (r) => hashOf(r.name, r.source),
  subclass: (r) =>
    `${hashOf(r.className, r.classSource)},${hashOf('sub', r.shortName || r.name, r.source)}`,
  classFeature: (r) =>
    hashOf(r.name, r.className, r.classSource, r.level, r.source),
  subclassFeature: (r) =>
    hashOf(
      r.name,
      r.className,
      r.classSource,
      r.subclassShortName,
      r.subclassSource,
      r.level,
      r.source,
    ),
  optionalfeature: (r) => hashOf(r.name, r.source),
  feat: (r) => hashOf(r.name, r.source),
};

const PROPS = ['class', 'subclass', 'classFeature', 'subclassFeature'] as const;
type ClassProp = (typeof PROPS)[number];

const SRC_PHB = 'PHB';
const SRC_5ETOOLS_TMP = 'SRC_5ETOOLS_TMP';
const STR_GENERIC = 'Generic';

// --- Entry points ------------------------------------------------------------

/** The site's classes, subclasses and features, in upstream's order. */
export function resolveClasses(
  data: SiteClassData,
  opts: ClassResolveOptions = {},
): ResolvedClasses {
  const merged = mergeSiteFiles(data.files);
  const unresolved = new Unresolved(opts.audit);
  const lookups: RefLookups = {
    optionalfeature: indexRecords(
      'optionalfeature',
      tagged(data.optionalfeatures, 'optionalfeature'),
    ),
    feat: indexRecords('feat', withVersions(tagged(data.feats, 'feat'))),
  };
  return build(merged, lookups, unresolved, []);
}

/** One homebrew file's classes, subclasses and features, with the site's
 * (and its dependencies') to draw on. */
export function resolveBrewClasses(
  brew: BrewClassFile,
  opts: BrewClassOptions = {},
): ResolvedClasses {
  const { site, dependencies = [], audit } = opts;
  const deps = dependencies.map((d) => ({
    file: d,
    resolved: resolveBrewClasses(d, { site }),
  }));
  const own = tagFile(brew);
  // A `_copy` finds its base in the file, then the dependencies, then the
  // site; one that isn't found stays as written (listed in `unresolved`).
  // Upstream looks only in the files `_meta.dependencies` names (a site
  // file such as "sorcerer", or a homebrew source it loads from the
  // homebrew repository), so pass those files: see brewDependencySources.
  const sources: Partial<Record<ClassProp, Rec[]>>[] = [
    own,
    ...deps.map((d) => d.resolved.merged),
    site?.merged ?? {},
  ];
  const find = keyedCopyFinder<Rec>(
    Object.fromEntries(
      PROPS.map((p) => [p, sources.flatMap((s) => s[p] ?? [])]),
    ),
    (r, p) => HASHES[p](r),
  );
  const merged = Object.fromEntries(
    PROPS.map((p) => [
      p,
      (own[p] ?? []).map((rec) =>
        deepCopy(resolveCopy(rec, find, { prop: p, onMissing: 'keep', audit })),
      ),
    ]),
  ) as unknown as MergedClassData;
  const unresolved = new Unresolved(audit);
  for (const p of PROPS)
    for (const rec of merged[p])
      // Noted as copy-base-missing by resolveCopy.
      if (rec._copy)
        unresolved.add(
          `${p} _copy`,
          COPY_KEY_FIELDS[p].map((k) => (rec._copy as Rec)[k] ?? '').join('|'),
        );

  const many = (prop: 'optionalfeature' | 'feat', siteList: Rec[]) =>
    indexRecords(
      prop,
      withVersions(
        tagged(
          [
            ...siteList,
            ...dependencies.flatMap((d) => d[prop] ?? []),
            ...(brew[prop] ?? []),
          ],
          prop,
        ),
      ),
    );
  const lookups: RefLookups = {
    optionalfeature: many('optionalfeature', site?.optionalfeatures ?? []),
    feat: many('feat', site?.feats ?? []),
  };
  // Features: the file's, then its dependencies', then the site's.
  const cached: Rec[][] = [
    ...deps.map((d) => [
      ...d.resolved.classFeatures,
      ...d.resolved.subclassFeatures,
    ]),
  ];
  if (site) cached.unshift([...site.classFeatures, ...site.subclassFeatures]);
  const out = build(merged, lookups, unresolved, cached);
  const siteSubclassesOf = site?.subclassesOf;
  return {
    ...out,
    subclassesOf: (cls) =>
      attach(cls, [
        ...(siteSubclassesOf ? siteSubclassesOf(cls) : []),
        ...out.subclasses,
      ]),
  };
}

/** What a `_copy` names, in uid order, for `unresolved`. */
const COPY_KEY_FIELDS: Record<ClassProp, string[]> = {
  class: ['name', 'source'],
  subclass: ['shortName', 'className', 'classSource', 'source'],
  classFeature: ['name', 'className', 'classSource', 'level', 'source'],
  subclassFeature: [
    'name',
    'className',
    'classSource',
    'subclassShortName',
    'subclassSource',
    'level',
    'source',
  ],
};

/** The sources a homebrew file's `_meta.dependencies` names for class data
 * and what its refs name (class, subclass, the features, optional features,
 * feats), in order, once each. Upstream loads each as a site file (its
 * data/class/index.json key, e.g. "sorcerer") or else as a homebrew source
 * from the homebrew repository's source index; pass the homebrew ones to
 * resolveBrewClasses as `dependencies` (the site is always looked in). */
export function brewDependencySources(brew: { _meta?: Rec }): string[] {
  const deps = (brew._meta?.dependencies ?? {}) as Record<string, string[]>;
  return [
    ...new Set(
      [...PROPS, 'optionalfeature', 'feat'].flatMap((p) => deps[p] ?? []),
    ),
  ];
}

// --- Loading -----------------------------------------------------------------

/** `__prop` on every record of every array, as upstream's
 * DataUtil._mutAddProps does when a file loads. Copies. */
function tagFile(file: ClassFile): Partial<Record<ClassProp, Rec[]>> {
  const out: Partial<Record<ClassProp, Rec[]>> = {};
  for (const p of PROPS) if (file[p]) out[p] = tagged(file[p], p);
  return out;
}

const tagged = (list: readonly Rec[], prop: string): Rec[] =>
  list.map((rec) =>
    rec && typeof rec === 'object' ? { ...deepCopy(rec), __prop: prop } : rec,
  );

/** The site's files with `_copy` applied as DataUtil._pDoMetaMerge does:
 * first against the files `_meta.dependencies` names (an error when not
 * found, unless the prop also has internal copies), then, for the props in
 * `_meta.internalCopies`, against the file itself. Copies in any other prop
 * stay as written. Returns the four arrays, files in order. */
function mergeSiteFiles(files: Record<string, ClassFile>): MergedClassData {
  const done = new Map<string, Partial<Record<ClassProp, Rec[]>>>();
  const merge = (
    key: string,
    stack: string[] = [],
  ): Partial<Record<ClassProp, Rec[]>> => {
    const hit = done.get(key);
    if (hit) return hit;
    const file = files[key];
    if (!file) throw new Error(`class data: no file "${key}"`);
    if (stack.includes(key))
      throw new Error(`class data: "${key}" depends on itself`);
    const data = tagFile(file);
    const meta = (file._meta ?? {}) as {
      dependencies?: Record<string, string[]>;
      internalCopies?: string[];
    };
    const internal = meta.internalCopies ?? [];
    for (const [prop, keys] of Object.entries(meta.dependencies ?? {})) {
      if (!isClassProp(prop) || !data[prop]) continue;
      const parents = keys.flatMap(
        (k) => merge(k, [...stack, key])[prop] ?? [],
      );
      const find = finderFor(prop, parents);
      const isError = !internal.includes(prop);
      data[prop] = data[prop].map((rec) =>
        rec._copy
          ? resolveCopy(rec, find, {
              prop,
              onMissing: isError ? 'throw' : 'keep',
            })
          : rec,
      );
    }
    for (const prop of internal) {
      if (!isClassProp(prop) || !data[prop]) continue;
      const list = data[prop];
      const find = finderFor(prop, list);
      data[prop] = list.map((rec) =>
        rec._copy ? resolveCopy(rec, find, { prop, onMissing: 'throw' }) : rec,
      );
    }
    done.set(key, data);
    return data;
  };
  const all = Object.keys(files).map((k) => merge(k));
  return Object.fromEntries(
    PROPS.map((p) => [p, all.flatMap((d) => d[p] ?? []).map(deepCopy)]),
  ) as unknown as MergedClassData;
}

const isClassProp = (p: string): p is ClassProp =>
  (PROPS as readonly string[]).includes(p);

const finderFor = (prop: ClassProp, list: Rec[]): CopyFinder<Rec> =>
  keyedCopyFinder<Rec>({ [prop]: list }, (r) => HASHES[prop](r));

/** Records and their `_versions`, as the loader's cache holds them. */
function withVersions(list: Rec[]): Rec[] {
  return list.flatMap((rec) =>
    rec._versions
      ? [rec, ...getVersions(rec, { prop: rec.__prop as string })]
      : [rec],
  );
}

/** Source and hash → record, a later one winning (the loader's cache). */
type RecordIndex = Map<string, Rec>;
const cacheKey = (source: unknown, hash: string) =>
  `${String(source).toLowerCase()}|${hash.toLowerCase()}`;

function indexRecords(prop: string, list: Rec[]): RecordIndex {
  const out: RecordIndex = new Map();
  for (const rec of list) out.set(cacheKey(rec.source, HASHES[prop](rec)), rec);
  return out;
}

class Unresolved {
  private seen = new Set<string>();
  list: string[] = [];
  private audit?: Audit;
  constructor(audit?: Audit) {
    this.audit = audit;
  }
  /** `rec`: the record that names it, for the audit. */
  add(prop: string, uid: unknown, rec?: Rec) {
    if (rec)
      this.audit?.note({
        kind: 'ref-unresolved',
        record: auditRecord(rec),
        where: `${String(rec.__prop)} ${prop}`,
        detail: String(uid),
      });
    const s = `${prop}: ${String(uid)}`;
    if (this.seen.has(s.toLowerCase())) return;
    this.seen.add(s.toLowerCase());
    this.list.push(s);
  }
}

// --- Building ------------------------------------------------------------------

interface RefLookups {
  optionalfeature: RecordIndex;
  feat: RecordIndex;
}

/** Features dereferenced, then classes and subclasses built from them.
 * `cached`: features from elsewhere (site, dependencies) a ref or uid may
 * name, looked in after the file's own; later lists win. */
function build(
  merged: MergedClassData,
  lookups: RefLookups,
  unresolved: Unresolved,
  cached: Rec[][],
): ResolvedClasses {
  const external = {
    classFeature: new Map<string, Rec>(),
    subclassFeature: new Map<string, Rec>(),
  };
  for (const list of cached)
    for (const f of list) {
      const prop = f.__prop as 'classFeature' | 'subclassFeature';
      external[prop]?.set(cacheKey(f.source, HASHES[prop](f)), f);
    }

  const classFeatures = dereference(
    'classFeature',
    merged.classFeature,
    lookups,
    external,
    unresolved,
  );
  for (const f of classFeatures)
    external.classFeature.set(cacheKey(f.source, HASHES.classFeature(f)), f);
  const subclassFeatures = dereference(
    'subclassFeature',
    merged.subclassFeature,
    lookups,
    external,
    unresolved,
  );
  for (const f of subclassFeatures)
    external.subclassFeature.set(
      cacheKey(f.source, HASHES.subclassFeature(f)),
      f,
    );

  const classes = dedupe(
    'class',
    merged.class
      .flatMap((cls) => [cls, ...versionsOf(cls)])
      .map((cls) =>
        withFeatures(cls, 'classFeature', external.classFeature, unresolved),
      ),
  ) as ResolvedClass[];
  const subclasses = dedupe(
    'subclass',
    merged.subclass
      .flatMap((sc) => [sc, ...versionsOf(sc)])
      .map((sc) =>
        withFeatures(
          sc,
          'subclassFeature',
          external.subclassFeature,
          unresolved,
        ),
      ),
  ) as ResolvedSubclass[];

  return {
    classes,
    subclasses,
    classFeatures: classFeatures as ResolvedFeature[],
    subclassFeatures: subclassFeatures as ResolvedFeature[],
    subclassesOf: (cls) => attach(cls, subclasses),
    unresolved: unresolved.list,
    merged,
  };
}

const versionsOf = (rec: Rec): Rec[] =>
  rec._versions ? getVersions(rec, { prop: rec.__prop as string }) : [];

/** One record per page hash, a later one replacing an earlier in its place. */
function dedupe(prop: string, list: Rec[]): Rec[] {
  const byHash = new Map<string, Rec>();
  for (const rec of list) byHash.set(HASHES[prop](rec).toLowerCase(), rec);
  return [...byHash.values()];
}

/** The class page's subclasses for `cls` (classes.js
 * `_addData_addSubclassData`, filter-classes.js `mutateForFilters`). */
function attach(
  cls: { name: string; source?: string },
  subclasses: readonly ResolvedSubclass[],
): ResolvedSubclass[] {
  const name = cls.name.toLowerCase();
  const source = (cls.source || SRC_PHB).toLowerCase();
  return subclasses
    .filter(
      (sc) =>
        sc.className !== STR_GENERIC &&
        sc.classSource !== STR_GENERIC &&
        String(sc.className).toLowerCase() === name &&
        String(sc.classSource || SRC_PHB).toLowerCase() === source,
    )
    .map((sc) => ({
      ...sc,
      source: sc.source || cls.source || SRC_PHB,
      shortName: sc.shortName || sc.name,
    }))
    .sort((a, b) => ascSortLower(a.name, b.name));
}

// --- Classes and subclasses ------------------------------------------------------

interface Unpacked {
  name: string;
  className: string;
  classSource: string;
  subclassShortName?: string;
  subclassSource?: string;
  level: number;
  source: string;
  displayText?: string;
}

/** DataUtil.class.unpackUidClassFeature. */
export function unpackClassFeatureUid(uid: string): Unpacked {
  const [name, className, classSourceRaw, level, source, displayText] = uid
    .split('|')
    .map((s) => s.trim());
  const classSource = classSourceRaw || SRC_PHB;
  return {
    name,
    className,
    classSource,
    level: Number(level),
    source: source || classSource,
    displayText,
  };
}

/** DataUtil.class.unpackUidSubclassFeature. */
export function unpackSubclassFeatureUid(uid: string): Unpacked {
  const [
    name,
    className,
    classSourceRaw,
    subclassShortName,
    subclassSourceRaw,
    level,
    source,
    displayText,
  ] = uid.split('|').map((s) => s.trim());
  const subclassSource = subclassSourceRaw || SRC_PHB;
  return {
    name,
    className,
    classSource: classSourceRaw || SRC_PHB,
    subclassShortName,
    subclassSource,
    level: Number(level),
    source: source || subclassSource,
    displayText,
  };
}

/** DataTypeLoaderCustomClassesSubclass._pGetDereferencedClassData /
 * _pGetDereferencedSubclassData: a copy of `rec` with its feature uids
 * replaced by copies of the features, by level. */
function withFeatures(
  raw: Rec,
  propFeature: 'classFeature' | 'subclassFeature',
  features: Map<string, Rec>,
  unresolved: Unresolved,
): Rec {
  const rec = deepCopy(raw);
  delete rec._versions;
  const propFeatures = `${propFeature}s`;
  const refs = rec[propFeatures] as (string | Rec)[] | undefined;
  // Legacy data: features written out in full.
  if (
    refs &&
    refs.every((it) => typeof it !== 'string' && !(it as Rec)[propFeature])
  )
    return rec;

  const isClass = propFeature === 'classFeature';
  const byLevel: Record<number, Rec[]> = {};
  for (const ref of refs ?? []) {
    const uid = (
      typeof ref === 'object' && ref[propFeature] ? ref[propFeature] : ref
    ) as string;
    const u = isClass
      ? unpackClassFeatureUid(uid)
      : unpackSubclassFeatureUid(uid);
    if (
      !u.name ||
      !u.className ||
      (!isClass && !u.subclassShortName) ||
      !u.level ||
      Number.isNaN(u.level)
    )
      continue;
    if (u.source === SRC_5ETOOLS_TMP) continue;
    const found = features.get(
      cacheKey(u.source, HASHES[propFeature](u as unknown as Rec)),
    );
    if (!found) {
      unresolved.add(propFeature, uid, rec);
      continue;
    }
    const feature = deepCopy(found);
    feature.type ||= 'entries';
    if (u.displayText) feature._displayName = u.displayText;
    const meta = typeof ref === 'object' ? ref : {};
    if (meta.tableDisplayName)
      feature._displayNameTable = meta.tableDisplayName;
    if (meta.gainSubclassFeature) feature.gainSubclassFeature = true;
    if (meta.gainSubclassFeatureHasContent)
      feature.gainSubclassFeatureHasContent = true;
    if (rec.otherSources && rec.source === feature.source)
      feature.otherSources = deepCopy(rec.otherSources);
    nest(feature);
    const level = (feature.level as number) || 1;
    (byLevel[level] ||= []).push(feature);
  }

  const levels = Object.keys(byLevel)
    .map(Number)
    .sort((a, b) => a - b);
  rec[propFeatures] = isClass
    ? [...new Array(Math.max(0, ...levels))].map((_, i) => byLevel[i + 1] || [])
    : levels.map((l) => byLevel[l]);
  return rec;
}

/** _mutEntryNestLevel: `header: N` wraps the feature N - 1 times in an
 * entry with no name, page or source. */
function nest(feature: Rec): void {
  const depth = (feature.header == null ? 1 : (feature.header as number)) - 1;
  for (let i = 0; i < depth; ++i) {
    const inner = deepCopy(feature);
    feature.entries = [inner];
    delete feature.name;
    delete feature.page;
    delete feature.source;
  }
}

// --- Dereferencing ------------------------------------------------------------

const REF_TYPES = new Set([
  'refClassFeature',
  'refSubclassFeature',
  'refOptionalfeature',
  'refFeat',
  'refItemEntry',
]);

/** MiscUtil.GENERIC_WALKER_ENTRIES_KEY_BLOCKLIST: keys the walk skips. */
const WALK_SKIP = new Set([
  'caption',
  'type',
  'colLabels',
  'colLabelRows',
  'name',
  'colStyles',
  'style',
  'shortName',
  'subclassShortName',
  'id',
  'path',
  'source',
]);

const isRefString = (v: unknown) =>
  typeof v === 'string' && v.startsWith('{#') && v.endsWith('}');
const isRefObject = (v: unknown): v is Rec =>
  !!v && typeof v === 'object' && REF_TYPES.has((v as Rec).type as string);

function hasRefs(v: unknown): boolean {
  if (isRefString(v)) return true;
  if (Array.isArray(v)) return v.some(hasRefs);
  if (v && typeof v === 'object') {
    if (isRefObject(v)) return true;
    return Object.entries(v).some(([k, x]) => !WALK_SKIP.has(k) && hasRefs(x));
  }
  return false;
}

interface RefSlot {
  array: unknown[];
  ix: number;
  ref: Rec | string;
}

/** Every ref in `v`, in upstream's walk order: an array's refs, then those
 * nested in its items. */
function collectRefs(v: unknown, out: RefSlot[] = []): RefSlot[] {
  if (Array.isArray(v)) {
    v.forEach((it, ix) => {
      if (isRefObject(it) || isRefString(it))
        out.push({ array: v, ix, ref: it as Rec | string });
    });
    for (const it of v) collectRefs(it, out);
  } else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v))
      if (!WALK_SKIP.has(k)) collectRefs(x, out);
  return out;
}

const MAX_ROUNDS = 25;

/** DataLoaderDereferencerFacade.pGetDereferenced for one kind of feature:
 * the features (one per page hash) without refs first, in order, then each
 * as its last ref resolves, then those with refs left. */
function dereference(
  prop: 'classFeature' | 'subclassFeature',
  raw: Rec[],
  lookups: RefLookups,
  external: Record<'classFeature' | 'subclassFeature', Map<string, Rec>>,
  unresolved: Unresolved,
): Rec[] {
  const withRefs = new Map<string, Rec>();
  const done = new Map<string, Rec>();
  for (const ent of raw) {
    const hash = HASHES[prop](ent);
    if (hasRefs(ent.entries)) withRefs.set(hash, deepCopy(ent));
    else done.set(hash, deepCopy(ent));
  }

  const find = (ref: Rec): Rec | undefined => {
    switch (ref.type) {
      case 'refClassFeature':
      case 'refSubclassFeature': {
        const p =
          ref.type === 'refClassFeature' ? 'classFeature' : 'subclassFeature';
        const uid = String(ref[p]);
        const u =
          p === 'classFeature'
            ? unpackClassFeatureUid(uid)
            : unpackSubclassFeatureUid(uid);
        const hash = HASHES[p](u as unknown as Rec);
        const hit =
          (p === prop ? done.get(hash) : undefined) ??
          external[p].get(cacheKey(u.source, hash));
        if (!hit) return undefined;
        const cpy = deepCopy(hit);
        cpy.type ||= 'entries';
        delete cpy.header;
        if (ref.name) cpy.name = ref.name;
        return cpy;
      }
      case 'refOptionalfeature':
      case 'refFeat': {
        const p = ref.type === 'refFeat' ? 'feat' : 'optionalfeature';
        const [name, source] = String(ref[p])
          .split('|')
          .map((s) => s.trim());
        const src = source || SRC_PHB;
        const hit = lookups[p].get(
          cacheKey(src, HASHES[p]({ name, source: src })),
        );
        if (!hit) return undefined;
        const cpy = deepCopy(hit);
        cpy.type ||= 'entries';
        if (!(ref.preserve as Rec | undefined)?.prerequisite)
          delete cpy.prerequisite;
        if (p === 'optionalfeature') {
          delete cpy.featureType;
          if ((ref.preserve as Rec | undefined)?.consumes && cpy.entries)
            (cpy.entries as unknown[]).unshift(costEntry(cpy));
        }
        if (ref.name) cpy.name = ref.name;
        return cpy;
      }
      default:
        return undefined;
    }
  };

  for (let round = 0; round < MAX_ROUNDS && withRefs.size; ++round)
    for (const [hash, ent] of [...withRefs]) {
      const slots = collectRefs(ent.entries);
      let replaced = 0;
      for (const slot of slots) {
        const cpy = typeof slot.ref === 'string' ? undefined : find(slot.ref);
        if (!cpy) continue;
        slot.array[slot.ix] = cpy;
        replaced++;
      }
      if (replaced === slots.length) {
        withRefs.delete(hash);
        done.set(hash, ent);
      }
    }

  for (const ent of withRefs.values())
    for (const { ref } of collectRefs(ent.entries)) {
      if (typeof ref === 'string') unresolved.add('ref', ref, ent);
      else {
        const p = REF_PROP[ref.type as string];
        unresolved.add(p, ref[p], ent);
      }
    }

  const out = new Map<string, Rec>(done);
  for (const [hash, ent] of withRefs) out.set(hash, ent);
  return [...out.values()];
}

const REF_PROP: Record<string, string> = {
  refClassFeature: 'classFeature',
  refSubclassFeature: 'subclassFeature',
  refOptionalfeature: 'optionalfeature',
  refFeat: 'feat',
  refItemEntry: 'itemEntry',
};

// costEntry lives with optional features; re-exported for older callers.
export { costEntry };
