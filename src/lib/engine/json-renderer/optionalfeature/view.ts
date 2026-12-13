// Generated copy, edits will be replaced.
/**
 * src/optionalfeature/view.ts — an optional feature as plain display data.
 *
 * Every output builds from an OptionalfeatureView. Upstream's optional features
 * page (js/render-optionalfeatures.js) shows the name, the prerequisites,
 * the cost, the entries, an "earlier version" note and the source; the
 * feature type shows in the page's detail bar. Spells, senses and
 * proficiencies granted are filter and sheet data (the entries say them).
 * scripts/optionalfeature-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { prerequisiteText, type Prerequisite } from '../core/prerequisite.ts';
import type { Entry } from '../core/types.ts';
import {
  costEntry,
  featureTypes,
  previouslyPrintedEntry,
  typeText,
} from './format.ts';
import type { ResolvedOptionalfeature } from './resolve.ts';

export type OptionalfeatureStyle = 'classic' | 'one';

/** An optional feature record: the loose shape both upstream's loaded
 * records and our ResolvedOptionalfeature fit. */
export interface OptionalfeatureData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  featureType?: string | string[];
  prerequisite?: Prerequisite[];
  entries?: Entry[];
  [k: string]: unknown;
}

export interface OptionalfeatureView {
  name: string;
  source: string;
  page?: number;
  style: OptionalfeatureStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** The feature type codes, as the page sorts them: ["EI"]. */
  featureTypes: string[];
  /** "Eldritch Invocation"; "Fighting Style; Bard/Fighter". */
  type: string;
  /** The type as other pages name it: the codes in the data's order, as
   * the optional features page alone sorts them ("Fighting Style;
   * Fighter/Bard"). An embed's "Type:" note. */
  typeAsWritten: string;
  /** "Prerequisite: Level 5+ Warlock"; "" when none. */
  prerequisite: string;
  /** The prerequisites alone; "" when none. */
  prerequisiteSummary: string;
  /** "{@i Cost: 2 Sorcery Points}"; "" when none. */
  cost: string;
  entries: Entry[];
  /** "{@i An earlier version of this … is available in }…"; "" when none. */
  previouslyPrinted: string;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

export interface OptionalfeatureViewOptions {
  style: OptionalfeatureStyle;
  /** Feature type names beyond the site's (a homebrew file's
   * `_meta.optionalFeatureTypes`: code → name). */
  types?: Record<string, string>;
  /** A source's full name, for the "earlier version" note
   * (Parser.sourceJsonToFull); default the id. */
  sourceFull?: (source: string) => string;
}

/** `of`: one record from `resolveOptionalfeatures` / `resolveBrewOptionalfeatures`
 * (or upstream's loaded record). */
export function toOptionalfeatureView(
  of: ResolvedOptionalfeature | OptionalfeatureData,
  { style, types: extra, sourceFull }: OptionalfeatureViewOptions,
): OptionalfeatureView {
  const o = of as OptionalfeatureData;
  const base =
    o._versionBase_isVersion &&
    typeof o._versionBase_name === 'string' &&
    typeof o._versionBase_source === 'string'
      ? { name: o._versionBase_name, source: o._versionBase_source }
      : undefined;
  const types = featureTypes(o.featureType, extra);
  return {
    name: o._displayName || o.name,
    source: o.source,
    page: o.page,
    style,
    ...(base ? { versionOf: base } : {}),
    featureTypes: types,
    type: typeText(types, extra),
    typeAsWritten: typeText(
      o.featureType == null ? ['OTH'] : [o.featureType].flat().map(String),
      extra,
    ),
    prerequisite: prerequisiteText(o.prerequisite, { style }),
    prerequisiteSummary: prerequisiteText(o.prerequisite, {
      style,
      isSkipPrefix: true,
    }),
    cost: costEntry(o) ?? '',
    entries: o.entries ?? [],
    previouslyPrinted:
      previouslyPrintedEntry(o, { types, extra, sourceFull }) ?? '',
    sourceNotes: sourceNotes(o as FooterProps, { tag: 'optfeature' }),
  };
}
