// Generated copy, edits will be replaced.
/**
 * src/citation/resolve.ts — a homebrew file's citations as records:
 * `__prop` set (no `_copy`: the schema has none).
 */
import type { Rec } from '../core/copy.ts';
import { resolvePageRecords, type PageRecord } from '../core/page-records.ts';

export type ResolvedCitation = PageRecord;

export interface CitationFile {
  citation?: Rec[];
  _meta?: Rec;
}

/** One homebrew file's citations, in file order. */
export const resolveBrewCitations = (brew: CitationFile): ResolvedCitation[] =>
  resolvePageRecords(brew.citation ?? [], 'citation', {
    onMissing: 'keep',
    noVersions: true,
  });
