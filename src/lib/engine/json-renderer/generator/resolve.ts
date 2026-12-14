// Generated copy, edits will be replaced.
/**
 * src/generator/resolve.ts — encounter and name groups as records,
 * `__prop` set (no `_copy`: the schema has none).
 */
import type { Rec } from '../core/copy.ts';
import { resolvePageRecords, type PageRecord } from '../core/page-records.ts';

export interface GeneratorFile {
  encounter?: Rec[];
  name?: Rec[];
  _meta?: Rec;
}

export const resolveBrewEncounters = (brew: GeneratorFile): PageRecord[] =>
  resolvePageRecords(brew.encounter ?? [], 'encounter', {
    onMissing: 'keep',
    noVersions: true,
  });

export const resolveBrewNames = (brew: GeneratorFile): PageRecord[] =>
  resolvePageRecords(brew.name ?? [], 'name', {
    onMissing: 'keep',
    noVersions: true,
  });
