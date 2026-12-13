// Generated copy, edits will be replaced.
/**
 * src/sense/resolve.ts — raw sense data into the records `{@sense}` hovers
 * work from: `_copy` applied, `__prop` set (data/senses.json, one file, no
 * post-processing; src/core/page-records.ts).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedSense = PageRecord;

/** data/senses.json, or any file with a `sense` array. */
export interface SenseFile {
  sense?: Rec[];
  _meta?: Rec;
}

export interface SenseResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewSenseOptions extends SenseResolveOptions {
  /** The site's file (data/senses.json), for `_copy` bases. */
  site?: SenseFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: SenseFile[];
}

/** The site's senses, in file order. */
export function resolveSenses(
  data: SenseFile,
  opts: SenseResolveOptions = {},
): ResolvedSense[] {
  return resolvePageRecords(data.sense ?? [], 'sense', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's senses. */
export function resolveBrewSenses(
  brew: SenseFile,
  opts: BrewSenseOptions = {},
): ResolvedSense[] {
  return resolvePageRecords(brew.sense ?? [], 'sense', {
    fallback: filesFinder('sense', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
