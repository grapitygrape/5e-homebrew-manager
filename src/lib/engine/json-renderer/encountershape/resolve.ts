// Generated copy, edits will be replaced.
/**
 * src/encountershape/resolve.ts — encounter shapes as records: `_copy`
 * applied (the file, its dependencies, then the site's
 * data/encounterbuilder.json), `__prop` set.
 */
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export interface EncounterShapeFile {
  encounterShape?: Rec[];
  _meta?: Rec;
}

export const resolveBrewEncounterShapes = (
  brew: EncounterShapeFile,
  opts: { site?: EncounterShapeFile; dependencies?: EncounterShapeFile[] } = {},
): PageRecord[] =>
  resolvePageRecords(brew.encounterShape ?? [], 'encounterShape', {
    fallback: filesFinder('encounterShape', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    noVersions: true,
  });
