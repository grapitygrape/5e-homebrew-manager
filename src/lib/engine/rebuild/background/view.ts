// Generated copy of 5etools-rebuild src/background/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/view.ts — a background as plain display data.
 *
 * Every output builds from a BackgroundView. Upstream's backgrounds page
 * (js/render-backgrounds.js) shows the name, the prerequisites, the
 * entries and the source; the proficiency, equipment, ability and feat
 * fields are list and filter data (the entries already say them).
 * scripts/background-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { prerequisiteText, type Prerequisite } from '../core/prerequisite.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedBackground } from './resolve.ts';

export type BackgroundStyle = 'classic' | 'one';

/** A background record: the loose shape both upstream's loaded records and
 * our ResolvedBackground fit. */
export interface BackgroundData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  prerequisite?: Prerequisite[];
  entries?: Entry[];
  [k: string]: unknown;
}

export interface BackgroundView {
  name: string;
  source: string;
  page?: number;
  style: BackgroundStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** "Prerequisite: Dragonlance Campaign"; "" when none. */
  prerequisite: string;
  /** The prerequisites alone: "Dragonlance Campaign"; "" when none. */
  prerequisiteSummary: string;
  entries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** `bg`: one record from `resolveBackgrounds` / `resolveBrewBackgrounds`
 * (or upstream's loaded record). */
export function toBackgroundView(
  bg: ResolvedBackground | BackgroundData,
  { style }: { style: BackgroundStyle },
): BackgroundView {
  const b = bg as BackgroundData;
  const base =
    b._versionBase_isVersion &&
    typeof b._versionBase_name === 'string' &&
    typeof b._versionBase_source === 'string'
      ? { name: b._versionBase_name, source: b._versionBase_source }
      : undefined;
  return {
    name: b._displayName || b.name,
    source: b.source,
    page: b.page,
    style,
    ...(base ? { versionOf: base } : {}),
    prerequisite: prerequisiteText(b.prerequisite, { style }),
    prerequisiteSummary: prerequisiteText(b.prerequisite, {
      style,
      isSkipPrefix: true,
    }),
    entries: b.entries ?? [],
    sourceNotes: sourceNotes(b as FooterProps, { tag: 'background' }),
  };
}
