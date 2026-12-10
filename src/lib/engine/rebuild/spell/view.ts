// Generated copy of 5etools-rebuild src/spell/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/view.ts — a spell as plain display data.
 *
 * Every output (HTML now; Svelte, Markdown or Foundry later) builds from a
 * SpellView, so the rules for what a spell shows live here once. Header text
 * and entries keep their inline tags; each output decides how to render them.
 */
import { isClassicSource, type Edition } from '../core/sources.ts';
import type { Entry } from '../core/types.ts';
import {
  castingTime,
  components,
  duration,
  levelSchool,
  range,
  schoolName,
  type SpellData,
  type SpellStyle,
} from './format.ts';
import { sourceNotes } from './footer.ts';
import {
  sourcesNote,
  spellSources,
  type SourceLine,
  type SpellSourceLookup,
  type SubclassLookup,
} from './sources.ts';

export interface SpellView {
  name: string;
  source: string;
  page?: number;
  style: SpellStyle;
  /** Plain facts, for data attributes and frontmatter. */
  level?: number;
  /** The school's full name, lowercase ("evocation"). */
  school?: string;
  concentration: boolean;
  ritual: boolean;
  levelSchool: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  /** "Classes: …", "Subclasses: …" and the rest, in upstream's order. */
  sources: SourceLine[];
  /** The note upstream adds under some spells' sources, tagged; or "". */
  sourcesNote: string;
  /** "Reprinted as …", "Also found in …" and the like, beside the source. */
  sourceNotes: string[];
  entries: Entry[];
  higherLevel: Entry[];
}

/** `edition`: the homebrew file's _meta.edition, for sources upstream
 * doesn't know. `lookup` and `subclassLookup`: the site's generated
 * data/generated/gendata-{spell-source,subclass}-lookup.json. */
export function toSpellView(
  spell: SpellData,
  {
    style,
    lookup,
    subclassLookup,
    edition,
  }: {
    style: SpellStyle;
    lookup?: SpellSourceLookup;
    subclassLookup?: SubclassLookup;
    edition?: Edition;
  },
): SpellView {
  const classicSource = isClassicSource(spell.source, edition);
  const sources = spellSources(spell, { lookup, subclassLookup });
  return {
    name: spell.name,
    source: spell.source,
    page: spell.page,
    style,
    level: spell.level,
    school: spell.school ? schoolName(spell.school).toLowerCase() : undefined,
    concentration: (spell.duration ?? []).some((d) => d.concentration),
    ritual: !!spell.meta?.ritual,
    levelSchool: levelSchool(spell, style),
    castingTime: castingTime(spell, style),
    range: range(spell, style, { classicSource }),
    components: components(spell),
    duration: duration(spell, style),
    sources,
    sourcesNote: sourcesNote(spell, sources),
    sourceNotes: sourceNotes(spell),
    entries: (spell.entries ?? []) as Entry[],
    higherLevel: (spell.entriesHigherLevel ?? []) as Entry[],
  };
}
