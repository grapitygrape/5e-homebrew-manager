// Generated copy of 5etools-rebuild src/conditiondisease/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/view.ts — a condition, disease or status as plain
 * display data.
 *
 * Every output builds from a ConditionDiseaseView. Upstream's page
 * (js/render-conditionsdiseases.js) shows the name, the type in italics
 * (diseases only: "Magical Contagion"), the entries and the source.
 * scripts/conditiondisease-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';
import type {
  ConditionDiseaseProp,
  ResolvedConditionDisease,
} from './resolve.ts';

export type ConditionDiseaseStyle = 'classic' | 'one';

/** A condition, disease or status record: the loose shape both upstream's
 * loaded records and our ResolvedConditionDisease fit. `__prop` says which
 * (its tag and page section). */
export interface ConditionDiseaseData {
  name: string;
  source: string;
  page?: number;
  __prop: ConditionDiseaseProp;
  _displayName?: string;
  type?: string;
  entries?: Entry[];
  [k: string]: unknown;
}

export interface ConditionDiseaseView {
  name: string;
  source: string;
  page?: number;
  style: ConditionDiseaseStyle;
  /** "condition", "disease" or "status": the tag that links to it. */
  prop: ConditionDiseaseProp;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** The italic line under the name ("Magical Contagion"); "" when none.
   * May hold tags. */
  type: string;
  entries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** `ent`: one record from `resolveConditionsDiseases` /
 * `resolveBrewConditionsDiseases` (or upstream's loaded record). */
export function toConditionDiseaseView(
  ent: ResolvedConditionDisease | ConditionDiseaseData,
  { style }: { style: ConditionDiseaseStyle },
): ConditionDiseaseView {
  const c = ent as ConditionDiseaseData;
  const base =
    c._versionBase_isVersion &&
    typeof c._versionBase_name === 'string' &&
    typeof c._versionBase_source === 'string'
      ? { name: c._versionBase_name, source: c._versionBase_source }
      : undefined;
  return {
    name: c._displayName || c.name,
    source: c.source,
    page: c.page,
    style,
    prop: c.__prop,
    ...(base ? { versionOf: base } : {}),
    type: c.type ?? '',
    entries: c.entries ?? [],
    sourceNotes: sourceNotes(c as FooterProps, { tag: c.__prop }),
  };
}
