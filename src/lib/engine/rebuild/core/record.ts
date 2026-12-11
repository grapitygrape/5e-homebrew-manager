// Generated copy of 5etools-rebuild src/core/record.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/record.ts — any 5etools record with a name, a source and
 * entries, read into nodes. The shape every content type starts from before
 * it has a renderer of its own, and the base later types extend.
 */
import { text, type Block, type RefNode } from './doc.ts';
import { parseEntries } from './entries.ts';
import { sourceLine } from './sources.ts';
import type { Entry } from './types.ts';

export interface RecordData {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
}

export interface RecordDoc {
  /** The record as a reference, so outputs can ask `href` for its URL. */
  self: RefNode;
  name: string;
  source: string;
  page?: number;
  body: Block[];
  /** "XDMG, page 229", by the site's abbreviation. */
  sourceLine: string;
}

/** `tag` is the reference tag for the record's page ("item", "feat"). */
export function toRecordDoc(rec: RecordData, tag: string): RecordDoc {
  return {
    self: {
      kind: 'ref',
      tag,
      name: rec.name,
      source: rec.source,
      parts: [rec.name, rec.source],
      children: [text(rec.name)],
    },
    name: rec.name,
    source: rec.source,
    page: rec.page,
    // Depth 2, as upstream's pages, so named parts read "Name. Text…".
    body: parseEntries(rec.entries ?? [], 2),
    sourceLine: sourceLine(rec.source, rec.page),
  };
}
