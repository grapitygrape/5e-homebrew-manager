// Generated copy of 5etools-rebuild src/optionalfeature/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/doc.ts — an OptionalfeatureView read into nodes, ready for any
 * printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { OptionalfeatureStyle, OptionalfeatureView } from './view.ts';

export interface OptionalfeatureDoc extends RecordDoc {
  style: OptionalfeatureStyle;
  versionOf?: { name: string; source: string };
  type: string;
  /** The prerequisite line; empty when none. */
  prerequisite: Inline[];
  /** The prerequisites alone; empty when none. */
  prerequisiteSummary: Inline[];
  /** The cost line; empty when none. */
  cost: Inline[];
  /** The "earlier version" note; empty when none. */
  previouslyPrinted: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toOptionalfeatureDoc(
  view: OptionalfeatureView,
): OptionalfeatureDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'optfeature',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    type: view.type,
    prerequisite: parse(view.prerequisite),
    prerequisiteSummary: parse(view.prerequisiteSummary),
    cost: parse(view.cost),
    // Depth 2, as upstream's page: `renderer.render({entries}, 1)` renders
    // the wrapper at depth 1, so its parts sit at 2 and named ones run in
    // ("Quick Attack. As a Bonus Action, …"), as on the feats page.
    body: parseEntries(view.entries, 2, { style: view.style }),
    previouslyPrinted: parse(view.previouslyPrinted),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
