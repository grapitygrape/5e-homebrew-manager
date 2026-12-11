// Generated copy of 5etools-rebuild src/feat/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/doc.ts — a FeatView read into nodes, ready for any printer.
 *
 * The view keeps 5etools' own tagged strings; this parses them once per
 * render, so every output (HTML, Markdown, text, Discord) prints the same
 * words.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { FeatStyle } from './format.ts';
import type { FeatView } from './view.ts';

export interface FeatDoc extends RecordDoc {
  style: FeatStyle;
  category?: string;
  categoryText: string;
  repeatable: boolean;
  versionOf?: { name: string; source: string };
  /** The italic category and prerequisite line; empty when none. */
  prerequisite: Inline[];
  /** The prerequisites alone ("Level 4+"); empty when none. */
  prerequisiteSummary: Inline[];
  /** "Repeatable: Yes"; empty when not shown. */
  repeatableLine: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toFeatDoc(view: FeatView): FeatDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'feat',
  );
  return {
    ...record,
    style: view.style,
    category: view.category,
    categoryText: view.categoryText,
    repeatable: view.repeatable,
    versionOf: view.versionOf,
    prerequisite: parse(view.prerequisite),
    prerequisiteSummary: parse(view.prerequisiteSummary),
    repeatableLine: parse(view.repeatableLine),
    // Depth 2, as upstream's feats page renders `{entries}` at depth 1, so
    // named parts read "Name. Text…".
    body: parseEntries(view.entries, 2, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
