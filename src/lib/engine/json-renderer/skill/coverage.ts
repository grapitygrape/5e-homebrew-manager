// Generated copy, edits will be replaced.
/**
 * src/skill/coverage.ts — every property a skill can have, and what we do
 * with it. scripts/skill-coverage.ts checks it against the schema and the
 * site's data. Upstream's hover shows the name, the ability and the entries.
 */
import type { SkillView } from './view.ts';

export type PropCoverage = { shown: keyof SkillView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const SKILL_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  entries: { shown: 'entries' },
  ability: { shown: 'entries' },
  reprintedAs: SOURCES,
  srd: SOURCES,
  srd52: SOURCES,
  basicRules: SOURCES,
  basicRules2024: SOURCES,
  _copy: { hidden: 'applied by the resolver (resolve.ts)' },
};
