// Generated copy, edits will be replaced.
/**
 * src/skill/resolve.ts — raw skill data into the records `{@skill}` hovers
 * work from: `_copy` applied, `__prop` set (data/skills.json, one file, no
 * post-processing; src/core/page-records.ts).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedSkill = PageRecord;

/** data/skills.json, or any file with a `skill` array. */
export interface SkillFile {
  skill?: Rec[];
  _meta?: Rec;
}

export interface SkillResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewSkillOptions extends SkillResolveOptions {
  /** The site's file (data/skills.json), for `_copy` bases. */
  site?: SkillFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: SkillFile[];
}

/** The site's skills, in file order. */
export function resolveSkills(
  data: SkillFile,
  opts: SkillResolveOptions = {},
): ResolvedSkill[] {
  return resolvePageRecords(data.skill ?? [], 'skill', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's skills. */
export function resolveBrewSkills(
  brew: SkillFile,
  opts: BrewSkillOptions = {},
): ResolvedSkill[] {
  return resolvePageRecords(brew.skill ?? [], 'skill', {
    fallback: filesFinder('skill', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
