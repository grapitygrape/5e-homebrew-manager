import { backendCall } from './transport';

export type RepoUpdateMode = 'supported' | 'pinned' | 'latest' | 'follow';

/** What the next Prepare does to a repo (`RepoPlan::kind` in Rust). */
export type PlanKind =
  | 'supported'
  | 'pinned'
  | 'latest'
  | 'followSiteVersion'
  | 'followSiteDate'
  | 'notDownloaded';

export interface NextPrepare {
  kind: PlanKind;
  targetCommit: string | null;
  targetVersion: string | null;
  targetTimestamp: number | null;
  newerCount: number;
  atTarget: boolean;
}

export type SiteCompatibility = 'supported' | 'behind' | 'ahead' | 'unknown';

export interface SupportedSite {
  tag: string;
  version: string;
  commit: string;
  remote: string;
}

export interface RepoLockEntry {
  locked: boolean;
  /** `5e` update mode: `'supported'` (default), `'pinned'`, or `'latest'`. */
  mode?: RepoUpdateMode | null;
  pinnedRef: string | null;
  pinnedCommit: string | null;
  follow5ePackageJson: boolean;
  /** 5e-homebrew only: Prepare checks it out at its last commit before 5e's. */
  follow5eDate: boolean;
  note: string;
}

/** Effective update mode for the `5e` site repo, matching `RepoLockEntry::effective_mode("5e")`. */
export function effectiveSiteMode(
  lock: RepoLockEntry,
): Exclude<RepoUpdateMode, 'follow'> {
  if (lock.locked) return 'pinned';
  if (lock.mode === 'latest') return 'latest';
  if (lock.mode === 'pinned') return 'pinned';
  return 'supported';
}

export interface TagInfo {
  name: string;
  /** Unix seconds: the tagger date for annotated tags, else the commit date. */
  timestamp: number;
}

export interface RepoStatus {
  id: string;
  label: string;
  path: string;
  exists: boolean;
  branch: string;
  commit: string;
  fullCommit: string;
  commitDate: string;
  commitTimestamp: number;
  commitSubject: string;
  exactTag: string | null;
  nearestTag: string | null;
  versionTag: TagInfo | null;
  packageVersion: string | null;
  dirtyFiles: string[];
  aheadCount: number;
  behindCount: number;
  recentTags: TagInfo[];
  lock: RepoLockEntry;
  atPinnedCommit: boolean;
  nextPrepare: NextPrepare;
}

export interface SchemaSyncReport {
  siteVersion: string | null;
  expectedUtilsVersion: string | null;
  actualUtilsVersion: string | null;
  status: 'synced' | 'ahead' | 'behind' | 'unknown';
  message: string;
  homebrewCommitsAfter5e: number;
}

export interface ReposOverview {
  webRoot: string;
  siteDeployFolders: string[];
  configPath: string;
  repos: RepoStatus[];
  schemaSync: SchemaSyncReport;
  supportedSite: SupportedSite | null;
  siteCompatibility: SiteCompatibility;
}

export interface UpstreamRepoDelta {
  id: string;
  label: string;
  currentVersion: string | null;
  targetVersion: string | null;
  targetRef: string;
  targetDescribe: string | null;
  behindCommits: number;
}

export interface UpstreamIssue {
  category: 'patch' | 'copy' | 'diff' | 'script';
  module: string;
  moduleTitle: string;
  enabled: boolean;
  message: string;
}

export interface UpstreamCheckReport {
  checkedAt: number;
  fetched: boolean;
  upToDate: boolean;
  ready: boolean;
  site: UpstreamRepoDelta;
  utils: UpstreamRepoDelta | null;
  wantedUtils: string | null;
  patchesChecked: number;
  diffsChecked: number;
  issues: UpstreamIssue[];
  warnings: string[];
  supportedSite: SupportedSite | null;
  siteCompatibility: SiteCompatibility;
  /** The upstream target against `supportedSite`. */
  upstreamCompatibility: SiteCompatibility;
}

export const getReposOverview = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('get_repos_overview');

/** How a working brew stands against the homebrew repo's checkout (hm-core brew_refresh.rs). */
export type BrewState = 'local' | 'edited' | 'outdated' | 'same';

export interface BrewStatus {
  state: BrewState;
  /** The repo's copy, as `folder/file.json`; null when local. */
  repoFile: string | null;
}

/** Every working brew's status by filename, or null without a homebrew repo. */
export const homebrewRepoStatus = (): Promise<Record<string, BrewStatus> | null> =>
  backendCall('homebrew_repo_status');

export const fetchAllRepos = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('fetch_all_repos');

export const checkUpstreamUpdates = (
  fetch = true,
): Promise<UpstreamCheckReport> =>
  backendCall<UpstreamCheckReport>('check_upstream_updates', { fetch });

export const setRepoLock = (opts: {
  repoId: string;
  locked: boolean;
  pinCurrent: boolean;
  mode?: RepoUpdateMode;
  follow5ePackageJson?: boolean;
  follow5eDate?: boolean;
  note?: string;
}): Promise<ReposOverview> =>
  backendCall<ReposOverview>('set_repo_lock', opts);

export const switch5eToSupported = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('switch_5e_to_supported');

export const lockAllAtCurrent = (note?: string): Promise<ReposOverview> =>
  backendCall<ReposOverview>('lock_all_at_current', { note: note ?? null });

export const unlockAllRepos = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('unlock_all_repos');

export const checkoutRepoRef = (opts: {
  repoId: string;
  targetRef: string;
  lockAfter: boolean;
}): Promise<ReposOverview> =>
  backendCall<ReposOverview>('checkout_repo_ref', opts);

export const syncUtilsTo5e = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('sync_utils_to_5e');

export const syncHomebrewTo5eDate = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('sync_homebrew_to_5e_date');

/** Pin every repo at the commits the last Publish recorded. */
export const rollBackToPublished = (): Promise<ReposOverview> =>
  backendCall<ReposOverview>('roll_back_to_published');

/** The repo version a brew started from, and the repo's copy now (hm-core brew_update.rs). */
export interface HomebrewUpdateSource {
  outcome: 'waiting' | 'upToDate' | 'tooDifferent' | 'noHistory';
  base: string | null;
  theirs: string | null;
}

export const homebrewUpdateSource = (
  file: string,
): Promise<HomebrewUpdateSource> =>
  backendCall<HomebrewUpdateSource>('homebrew_update_source', { file });
