// Generated copy of 5etools-rebuild src/charoption/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/view.ts — a character creation option (a character
 * secret, a supernatural gift, a background feature replacement, a dark
 * gift) as plain display data.
 *
 * Every output builds from a CharoptionView. Upstream's page
 * (js/render-charcreationoptions.js, RenderCharCreationOptions) shows the
 * name, the prerequisite, a note for some option types
 * (Renderer.charoption.getOptionTypePreText), the entries and the source.
 * Its `optionType` is otherwise a list column. scripts/charoption-parity.ts
 * checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { prerequisiteText, type Prerequisite } from '../core/prerequisite.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedCharoption } from './resolve.ts';

export type CharoptionStyle = 'classic' | 'one';

/** A character creation option record: the loose shape both upstream's
 * loaded records and our ResolvedCharoption fit. */
export interface CharoptionData {
  name: string;
  source: string;
  page?: number;
  optionType?: string[];
  prerequisite?: Prerequisite[];
  entries?: Entry[];
  [k: string]: unknown;
}

/** Entries and the depth upstream renders them at. */
export interface CharoptionPart {
  entries: Entry[];
  depth: number;
}

export interface CharoptionView {
  name: string;
  source: string;
  page?: number;
  style: CharoptionStyle;
  versionOf?: { name: string; source: string };
  /** "Prerequisite: Human, Half-Elf, or Half-Orc"; "" when none. */
  prerequisite: string;
  /** The option-type notes, when there are any, then the entries. */
  parts: CharoptionPart[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** Renderer.charoption._OPTION_TYPE_ENTRIES: notes some option types
 * print before the entries. */
export const OPTION_TYPE_NOTES: Record<string, string> = {
  'RF:B':
    '{@note You may replace the standard feature of your background with this feature.}',
  CS: '{@note See the {@adventure Character Secrets|IDRotF|0|character secrets} section for more information.}',
};

/** `ent`: one record from `resolveCharoptions` / `resolveBrewCharoptions`
 * (or upstream's loaded record). */
export function toCharoptionView(
  ent: ResolvedCharoption | CharoptionData,
  { style }: { style: CharoptionStyle },
): CharoptionView {
  const c = ent as CharoptionData;
  const base =
    c._versionBase_isVersion &&
    typeof c._versionBase_name === 'string' &&
    typeof c._versionBase_source === 'string'
      ? { name: c._versionBase_name, source: c._versionBase_source }
      : undefined;
  const notes = (c.optionType ?? [])
    .map((t) => OPTION_TYPE_NOTES[t])
    .filter(Boolean);
  return {
    name: c.name,
    source: c.source,
    page: c.page,
    style,
    ...(base ? { versionOf: base } : {}),
    prerequisite: prerequisiteText(c.prerequisite, { style }),
    // Both render as `{type: "entries", entries}` at upstream's depth 0.
    parts: [
      ...(notes.length ? [{ entries: notes, depth: 1 }] : []),
      { entries: c.entries ?? [], depth: 1 },
    ],
    sourceNotes: sourceNotes(c as FooterProps, { tag: 'charoption' }),
  };
}
