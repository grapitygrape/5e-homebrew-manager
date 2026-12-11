// Generated copy of 5etools-rebuild src/background/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/doc.ts — a BackgroundView read into nodes, ready for any
 * printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { BackgroundStyle, BackgroundView } from './view.ts';

export interface BackgroundDoc extends RecordDoc {
  style: BackgroundStyle;
  versionOf?: { name: string; source: string };
  /** The prerequisite line; empty when none. */
  prerequisite: Inline[];
  /** The prerequisites alone; empty when none. */
  prerequisiteSummary: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toBackgroundDoc(view: BackgroundView): BackgroundDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'background',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    prerequisite: parse(view.prerequisite),
    prerequisiteSummary: parse(view.prerequisiteSummary),
    // Depth 1: upstream's page renders the entries inside a nameless
    // `{type: "entries"}` at depth 0, so named parts are headings ("Feature:
    // Shelter of the Faithful"), not run-in "Name." as on the feats page.
    body: parseEntries(view.entries, 1, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
