/**
 * configured-locations — every place the app reads from or writes to, built
 * from the Settings form as it stands (unsaved edits included), in the order
 * the form lists them. Each points at the field that sets it.
 */
import {
  SOURCE_REPOS,
  type FoundryInstall,
  type SourceRepoId,
} from '#lib/data/index.ts';

export interface ConfiguredLocation {
  label: string;
  /** Unique paths or URLs in order; empty when unset. */
  targets: string[];
  /** The id of the element that sets it on the Settings page. */
  field: string;
}

export interface LocationFields {
  paths: Record<
    'data' | 'schema' | 'guides' | 'homebrew' | 'partnered',
    string
  >;
  repos: Record<SourceRepoId, { path: string; url: string }>;
  siteFolders: string[];
  homebrewFolders: string[];
  foundryInstalls: FoundryInstall[];
}

export function configuredLocations(f: LocationFields): ConfiguredLocation[] {
  const list: ConfiguredLocation[] = [
    { label: 'Source data', targets: [f.paths.data], field: 'data' },
    { label: 'Brew schema', targets: [f.paths.schema], field: 'schema' },
    { label: 'Guides', targets: [f.paths.guides], field: 'guides' },
    { label: 'Homebrew', targets: [f.paths.homebrew], field: 'homebrew' },
    {
      label: 'Partnered brews',
      targets: [f.paths.partnered],
      field: 'partnered',
    },
    ...SOURCE_REPOS.map((r) => ({
      label: `${r.label} repo`,
      targets: [f.repos[r.id].path, f.repos[r.id].url],
      field: `repo-${r.id}-url`,
    })),
    {
      label: 'Site deploy folders',
      targets: f.siteFolders,
      field: 'site-deploy-folders',
    },
    {
      label: 'Homebrew deploy folders',
      targets: f.homebrewFolders,
      field: 'homebrew-deploy-folders',
    },
    {
      label: 'Foundry data folders',
      targets: f.foundryInstalls.map((i) => i.dataPath),
      field: 'foundry-installs',
    },
  ];
  return list.map((l) => ({
    ...l,
    targets: [...new Set(l.targets.map((t) => t.trim()).filter(Boolean))],
  }));
}
