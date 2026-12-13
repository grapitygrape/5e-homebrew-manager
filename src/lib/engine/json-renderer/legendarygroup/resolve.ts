// Generated copy, edits will be replaced.
/**
 * src/legendarygroup/resolve.ts — legendary groups (a creature's lair
 * actions, regional effects and mythic encounter) as the records
 * `{@legroup}` hovers work from. The creature resolver builds them
 * (src/creature/resolve.ts: `_copy`, templates, versions); this is its
 * groups alone, for a file of groups.
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  resolveBrewCreatures,
  resolveCreatures,
  type CreatureTemplates,
  type ResolvedLegendaryGroup,
  type SiteCreatureData,
} from '../creature/resolve.ts';

export type { ResolvedLegendaryGroup } from '../creature/resolve.ts';

/** data/bestiary/legendarygroups.json, or any file with a
 * `legendaryGroup` array (and its own `legendaryGroupTemplate`s). */
export interface LegendaryGroupFile {
  legendaryGroup?: Rec[];
  legendaryGroupTemplate?: Rec[];
  _meta?: Rec;
}

const NO_TEMPLATES: CreatureTemplates = {
  monsterTemplate: [],
  legendaryGroupTemplate: [],
};

const siteData = (
  data: LegendaryGroupFile,
  templates: CreatureTemplates,
): SiteCreatureData => ({
  files: {},
  templates,
  legendaryGroups: data.legendaryGroup ?? [],
});

export interface LegendaryGroupResolveOptions {
  /** data/bestiary/template.json, for a `_copy` that applies templates. */
  templates?: CreatureTemplates;
  /** Notes where the result differs from upstream's (src/core/audit.ts). */
  audit?: Audit;
}

/** The site's legendary groups, each followed by its versions. */
export function resolveLegendaryGroups(
  data: LegendaryGroupFile,
  opts: LegendaryGroupResolveOptions = {},
): ResolvedLegendaryGroup[] {
  return resolveCreatures(siteData(data, opts.templates ?? NO_TEMPLATES), {
    audit: opts.audit,
  }).legendaryGroups;
}

export interface BrewLegendaryGroupOptions extends LegendaryGroupResolveOptions {
  /** The site's groups (data/bestiary/legendarygroups.json). */
  site?: LegendaryGroupFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: LegendaryGroupFile[];
}

/** One homebrew file's legendary groups. */
export function resolveBrewLegendaryGroups(
  brew: LegendaryGroupFile,
  opts: BrewLegendaryGroupOptions = {},
): ResolvedLegendaryGroup[] {
  return resolveBrewCreatures(
    {
      legendaryGroup: brew.legendaryGroup ?? [],
      legendaryGroupTemplate: brew.legendaryGroupTemplate ?? [],
    },
    {
      site: siteData(opts.site ?? {}, opts.templates ?? NO_TEMPLATES),
      dependencies: opts.dependencies,
      audit: opts.audit,
    },
  ).legendaryGroups;
}
