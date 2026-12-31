// Generated copy, edits will be replaced.
/**
 * src/core/versions.ts — a record's `_versions` as records of their own,
 * as upstream's DataUtil.generic.getVersions builds them (js/utils.js:
 * getVersions, _getVersions_template, _getVersions_basic,
 * _getVersions_mutExpandCopy, _getVersion).
 *
 * Each version is a copy of its parent (minus `_versions` and the token and
 * fluff flags, its alternate sources without the version's own source)
 * with the version applied as a `_copy` that preserves every field, plus
 * the `_versionBase_*` fields naming the parent. An `_abstract` version
 * gives one record per `_implementations` entry, its `{{variables}}`
 * filled in.
 *
 * Every type uses this one; creatures add their `_version` variants with
 * `more` (src/creature/resolve.ts). Upstream's blocklist filter
 * (ExcludeUtil) isn't applied.
 */
import {
  applyCopy,
  deepCopy,
  keptCopy,
  mapStrings,
  type CopyOptions,
  type Rec,
} from './copy.ts';

/** The fields a version carries about its parent. */
export interface VersionBase {
  _versionBase_isVersion?: true;
  _versionBase_name?: string;
  _versionBase_source?: string;
  /** Upstream's page hash of the parent ("magic%20initiate_xphb"). */
  _versionBase_hash?: string;
  _versionBase_hasToken?: boolean;
  _versionBase_hasFluff?: boolean;
  _versionBase_hasFluffImages?: boolean;
}

/** Upstream's generic page hash (UrlUtil.URL_TO_HASH_GENERIC):
 * "magic%20initiate_xphb". */
export const genericHash = (rec: { name?: unknown; source?: unknown }) =>
  [rec.name, rec.source]
    .map((s) => encodeURIComponent(String(s).toLowerCase()).toLowerCase())
    .join('_');

export interface VersionOptions extends CopyOptions {
  /** The page's hash builder, for `_versionBase_hash` (default: generic). */
  hash?: (rec: Rec) => string;
  /** More versions after `_versions`, as `_versions` entries: a type's own
   * (DataUtil.monster's `_version` variants). */
  more?: (parent: Rec) => Rec[];
}

/** `parent`'s versions, in upstream's order. `parent` must carry its
 * `__prop`. With `onMissing: 'keep'`, one that can't be made is kept as
 * written (`keptCopy`). */
export function getVersions<T extends Rec>(
  parent: T,
  opts: VersionOptions = {},
): (T & VersionBase)[] {
  // A copy that failed is told of itself; its versions would lack the same.
  if (parent._copyError) return [];
  const list = [
    ...((parent._versions as Rec[] | undefined) ?? []),
    ...(opts.more?.(parent) ?? []),
  ];
  return (
    list
      .flatMap((ver) =>
        ver._abstract && (ver._implementations as Rec[] | undefined)?.length
          ? (ver._implementations as Rec[]).map((impl) =>
              implementation(ver._abstract as Rec, impl),
            )
          : [expandCopy(deepCopy(ver))],
      )
      .map((ver) => version(parent, ver, opts))
      // Nor is one told of that needs what a parent whose base is missing lacks.
      .filter((ver) => !(ver._copyError && parent._copy))
  );
}

/** An `_abstract` version filled in for one implementation. */
function implementation(abstract: Rec, impl: Rec): Rec {
  let out = expandCopy(deepCopy(abstract));
  const { _variables: vars, ...rest } = deepCopy(impl);
  if (vars)
    out = mapStrings(out, (s) =>
      s.replace(/{{([^}]+)}}/g, (_, k: string) => String((vars as Rec)[k])),
    ) as Rec;
  return Object.assign(out, rest);
}

/** A version's `_mod`, `_templates` and `_preserve` as a `_copy` (upstream
 * leaves `_templates` on the record too). */
function expandCopy(ver: Rec): Rec {
  ver._copy = {
    _mod: ver._mod,
    _templates: ver._templates,
    _preserve: ver._preserve || { '*': true },
  };
  delete ver._mod;
  delete ver._preserve;
  return ver;
}

const SOURCE_LISTS = ['additionalSources', 'otherSources', 'referenceSources'];

function version<T extends Rec>(
  parent: T,
  ver: Rec,
  { hash = genericHash, more: _more, ...opts }: VersionOptions,
): T & VersionBase {
  const base = deepCopy(parent) as Rec;
  for (const k of ['_versions', 'hasToken', 'hasFluff', 'hasFluffImages'])
    delete base[k];
  for (const k of SOURCE_LISTS) {
    const list = (base[k] as { source: string }[] | undefined)?.filter(
      (s) => s.source !== ver.source,
    );
    if (list?.length) base[k] = list;
    else delete base[k];
  }
  let out: T & VersionBase;
  try {
    out = applyCopy(base, deepCopy(ver), opts) as T & VersionBase;
  } catch (err) {
    if (opts.onMissing !== 'keep') throw err;
    out = keptCopy(ver, err, opts.audit) as T & VersionBase;
  }
  return Object.assign(out, {
    _versionBase_isVersion: true as const,
    _versionBase_name: parent.name as string,
    _versionBase_source: parent.source as string,
    _versionBase_hash: hash(parent),
    _versionBase_hasToken: parent.hasToken as boolean | undefined,
    _versionBase_hasFluff: parent.hasFluff as boolean | undefined,
    _versionBase_hasFluffImages: parent.hasFluffImages as boolean | undefined,
    __prop: parent.__prop,
  });
}
