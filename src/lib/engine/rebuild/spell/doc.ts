// Generated copy of 5etools-rebuild src/spell/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/doc.ts — a SpellView read into nodes, ready for any printer.
 *
 * The view keeps 5etools' own tagged strings; this parses them once per
 * render, so every output (HTML, Markdown, text, Discord) prints the same
 * words.
 */
import { text, type Block, type Inline, type RefNode } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { sourceAbv } from '../core/sources.ts';
import { parseInline } from '../core/tags.ts';
import type { SpellStyle } from './format.ts';
import { sourceRefTagged } from './sources.ts';
import type { SpellView } from './view.ts';

export interface SpellDoc {
  /** The spell as a reference, so outputs can ask `href` for its own URL. */
  self: RefNode;
  name: string;
  source: string;
  page?: number;
  style: SpellStyle;
  level?: number;
  school?: string;
  concentration: boolean;
  ritual: boolean;
  levelSchool: Inline[];
  /** Casting Time, Range, Components, Duration; empty ones dropped. */
  meta: { label: string; value: Inline[] }[];
  /** Description, then "At Higher Levels". */
  body: Block[];
  /** "Classes", "Subclasses", …, each ref as its own inline run. */
  sources: { label: string; refs: Inline[][] }[];
  sourcesNote: Inline[];
  sourceNotes: Inline[][];
  /** "XPHB, page 274", by the site's abbreviation. */
  sourceLine: string;
}

export function toSpellDoc(view: SpellView): SpellDoc {
  const meta = (
    [
      ['Casting Time', view.castingTime],
      ['Range', view.range],
      ['Components', view.components],
      ['Duration', view.duration],
    ] as const
  )
    .filter(([, value]) => value)
    .map(([label, value]) => ({ label, value: parseInline(value) }));

  return {
    self: {
      kind: 'ref',
      tag: 'spell',
      name: view.name,
      source: view.source,
      parts: [view.name, view.source],
      children: [text(view.name)],
    },
    name: view.name,
    source: view.source,
    page: view.page,
    style: view.style,
    level: view.level,
    school: view.school,
    concentration: view.concentration,
    ritual: view.ritual,
    levelSchool: parseInline(view.levelSchool),
    meta,
    // Depth 2, as upstream's spell page, so named parts read "Name. Text…".
    body: [
      ...parseEntries(view.entries, 2),
      ...parseEntries(view.higherLevel, 2),
    ],
    sources: view.sources.map((l) => ({
      label: l.label,
      refs: l.refs.map((r) => parseInline(sourceRefTagged(r))),
    })),
    sourcesNote: view.sourcesNote ? parseInline(view.sourcesNote) : [],
    sourceNotes: view.sourceNotes.map((n) => parseInline(n)),
    sourceLine: `${sourceAbv(view.source)}${view.page ? `, page ${view.page}` : ''}`,
  };
}
