// Generated copy of 5etools-rebuild src/conditiondisease/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/resolve.ts — raw conditions, diseases and statuses
 * into the records the conditions and diseases page and its links work
 * from: `__prop` set, any `_copy` applied, any `_versions` added. As
 * upstream's loader leaves them (DataUtil.condition, one file holding three
 * arrays; src/core/page-records.ts), in its order: conditions, diseases,
 * then statuses.
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

/** The page's three arrays, in upstream's order (UrlUtil.PAGE_TO_PROPS). */
export const CONDITION_DISEASE_PROPS = [
  'condition',
  'disease',
  'status',
] as const;
export type ConditionDiseaseProp = (typeof CONDITION_DISEASE_PROPS)[number];

export type ResolvedConditionDisease = PageRecord & {
  __prop: ConditionDiseaseProp;
};

/** data/conditionsdiseases.json, or any file with one of its arrays. */
export interface ConditionDiseaseFile {
  condition?: Rec[];
  disease?: Rec[];
  status?: Rec[];
  _meta?: Rec;
}

export interface ConditionDiseaseResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewConditionDiseaseOptions extends ConditionDiseaseResolveOptions {
  /** The site's file (data/conditionsdiseases.json), for `_copy` bases. */
  site?: ConditionDiseaseFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ConditionDiseaseFile[];
}

/** The site's conditions, diseases and statuses, in upstream's order. A
 * `_copy` whose base is missing throws, as upstream's site load does. */
export function resolveConditionsDiseases(
  data: ConditionDiseaseFile,
  opts: ConditionDiseaseResolveOptions = {},
): ResolvedConditionDisease[] {
  return CONDITION_DISEASE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(data[prop] ?? [], prop, {
        onMissing: 'throw',
        audit: opts.audit,
      }) as ResolvedConditionDisease[],
  );
}

/** One homebrew file's conditions, diseases and statuses. */
export function resolveBrewConditionsDiseases(
  brew: ConditionDiseaseFile,
  opts: BrewConditionDiseaseOptions = {},
): ResolvedConditionDisease[] {
  return CONDITION_DISEASE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(brew[prop] ?? [], prop, {
        fallback: filesFinder(prop, [
          ...(opts.dependencies ?? []),
          opts.site ?? {},
        ]),
        onMissing: 'keep',
        audit: opts.audit,
      }) as ResolvedConditionDisease[],
  );
}
