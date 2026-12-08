/**
 * lib/services/setup-service.ts — what the setup screen starts from and what
 * finishing it writes.
 *
 * INTENT
 *   The draft comes from `sourceRepos` when setup has run before, else from
 *   the sources an older config already points at, so an existing install
 *   opens setup prefilled. Finishing writes the repos, the sources they feed,
 *   the deploy lists and the completed marker in one save. Guides and the
 *   other app settings are left as they are. The first finish also starts the
 *   blocklist, so only the core books are on until the user picks more.
 */
import {
  DEFAULT_CONFIG,
  SOURCE_REPOS,
  commonParent,
  derivedSources,
  flatRepoFolders,
  isDownloaded,
  legacyRepoPaths,
  siteHomebrewFolders,
  withoutPaths,
} from '#lib/data/index.ts';
import type {
  DataSourceConfig,
  SourceRepo,
  SourceRepoId,
  SourceRepos,
} from '#lib/data/index.ts';
import { seedBlocklist } from './blocklist-service';
import { configProvider } from './config';
import { resetDataSource } from './datasource';

export interface SetupDraft {
  repos: Record<SourceRepoId, SourceRepo>;
  parent: string;
  siteDeployFolders: string[];
  homebrewDeployFolders: string[];
}

export function setupCompleted(): boolean {
  return !!configProvider().stored().setup?.completedAt;
}

function isContainerRuntime(): boolean {
  return (
    typeof process !== 'undefined' && process.env?.HBM_CONTAINER === '1'
  );
}

const CONTAINER_REPO_PATHS = flatRepoFolders('/data/repos');

/**
 * The sources an older config set itself. The built-in defaults point at
 * ./data-sources, which nobody chose, so they don't count as repo folders.
 */
function chosenSources(cfg: DataSourceConfig): DataSourceConfig {
  const chosen = <T extends { path?: string }>(ref: T, fallback: T): T =>
    ref.path === fallback.path ? { ...ref, path: '' } : ref;
  return {
    ...cfg,
    data: chosen(cfg.data, DEFAULT_CONFIG.data),
    schema: chosen(cfg.schema, DEFAULT_CONFIG.schema),
  };
}

export function setupDraft(): SetupDraft {
  const provider = configProvider();
  const stored = provider.stored().sourceRepos;
  const isContainer = isContainerRuntime();
  const legacy = legacyRepoPaths(chosenSources(provider.effectiveConfig()));
  const repos = {} as Record<SourceRepoId, SourceRepo>;
  for (const info of SOURCE_REPOS) {
    const { id } = info;
    repos[id] = stored
      ? { url: stored[id]?.url ?? '', path: stored[id]?.path ?? '' }
      : {
          url: '',
          path: isContainer ? CONTAINER_REPO_PATHS[id] : legacy[id],
        };
    if (info.downloadable) repos[id].download = isDownloaded(info, stored?.[id]);
  }
  const app = provider.effectiveAppSettings();
  const siteDeployFolders =
    app.siteDeployFolders.length > 0
      ? app.siteDeployFolders
      : isContainer
        ? ['/data/site']
        : [];
  const rawParent = commonParent(Object.values(repos).map((r) => r.path));
  const parent =
    !stored && isContainer
      ? '/data/repos'
      : rawParent && Object.values(repos).some((r) => r.path.trim().startsWith('/'))
        ? `/${rawParent.replace(/^\/+/, '')}`
        : rawParent;
  return {
    repos,
    parent,
    siteDeployFolders,
    // Each site folder's homebrew/ is added on finish, so it isn't listed here.
    homebrewDeployFolders: withoutPaths(
      app.homebrewDeployFolders,
      siteHomebrewFolders(siteDeployFolders),
    ),
  };
}

const cleanList = (list: string[]) => list.map((s) => s.trim()).filter(Boolean);

export async function completeSetup(
  draft: SetupDraft,
  now: Date = new Date(),
): Promise<void> {
  const provider = configProvider();
  const firstSetup = !setupCompleted();
  const sourceRepos: SourceRepos = {};
  for (const info of SOURCE_REPOS) {
    const { id } = info;
    const url = draft.repos[id].url.trim();
    const path = draft.repos[id].path.trim();
    if (!url && !path) continue;
    sourceRepos[id] = { url, path };
    if (info.downloadable)
      sourceRepos[id].download = isDownloaded(info, draft.repos[id]);
  }
  const siteDeployFolders = cleanList(draft.siteDeployFolders);
  const siteHomebrew = siteHomebrewFolders(siteDeployFolders);
  // homebrew stays the 5e checkout's homebrew/, even in Docker: Prepare builds
  // and Publish mirrors that folder, so brews kept anywhere else never go live.
  const derived = derivedSources(sourceRepos);
  await provider.save(
    derived,
    {
      ...provider.effectiveAppSettings(),
      siteDeployFolders,
      homebrewDeployFolders: [
        ...siteHomebrew,
        ...withoutPaths(cleanList(draft.homebrewDeployFolders), siteHomebrew),
      ],
    },
    { sourceRepos, setup: { completedAt: now.toISOString() } },
  );
  resetDataSource();
  if (firstSetup) await seedBlocklist();
}
