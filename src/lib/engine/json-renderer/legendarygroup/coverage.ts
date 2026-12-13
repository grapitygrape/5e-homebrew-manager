// Generated copy, edits will be replaced.
/**
 * src/legendarygroup/coverage.ts — every property a legendary group can
 * have, and what we do with it. scripts/legendarygroup-coverage.ts checks
 * it against the schema and the site's data. Upstream's hover shows the
 * name, the lair actions, regional effects and mythic encounter, and the
 * source.
 */
import type { LegendaryGroupView } from './view.ts';

export type PropCoverage =
  { shown: keyof LegendaryGroupView } | { hidden: string };

const SOURCES = { shown: 'sourceNotes' } as const;

export const LEGENDARY_GROUP_PROPS: Record<string, PropCoverage> = {
  name: { shown: 'name' },
  source: { shown: 'source' },
  page: { shown: 'page' },
  lairActions: { shown: 'entries' },
  regionalEffects: { shown: 'entries' },
  mythicEncounter: { shown: 'entries' },
  additionalSources: SOURCES,
  _copy: { hidden: 'applied by the resolver (src/creature/resolve.ts)' },
  _versions: { hidden: 'records of their own (src/creature/resolve.ts)' },
};
