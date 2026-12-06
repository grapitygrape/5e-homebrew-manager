/**
 * lib/services/setup-defaults.ts — what a first run starts from when nothing
 * is set yet: the repo links from a gist, and for a portable copy or Docker,
 * folders next to the app.
 *
 * INTENT
 *   The links live in a gist, not the app, so they can follow the mirrors
 *   when they move without a release. Defaults only fill blanks: a saved
 *   setup, a typed value or a checkout's own remote always wins.
 */
import { SOURCE_REPOS, flatRepoFolders } from '#lib/data/index.ts';
import { join } from '#lib/fs/path.ts';
import type { SourceRepoId } from '#lib/data/index.ts';
import type { SetupDraft } from './setup-service';

export const REPO_DEFAULTS_URL =
  'https://gist.githubusercontent.com/grapitygrape/191701a242dd79da26d1451c002cc743/raw/gistfile1.txt';

export type RepoDefaults = Partial<
  Record<SourceRepoId, { url: string; download?: boolean }>
>;

/** The gist's `repos`, keeping only known ids with a URL. */
export function parseRepoDefaults(raw: unknown): RepoDefaults {
  const repos = (raw as { repos?: unknown } | null)?.repos;
  if (!repos || typeof repos !== 'object') return {};
  const out: RepoDefaults = {};
  for (const { id } of SOURCE_REPOS) {
    const entry = (repos as Record<string, unknown>)[id] as
      { url?: unknown; download?: unknown } | undefined;
    if (typeof entry?.url !== 'string' || !entry.url.trim()) continue;
    out[id] = { url: entry.url.trim() };
    if (typeof entry.download === 'boolean') out[id].download = entry.download;
  }
  return out;
}

export async function fetchRepoDefaults(): Promise<RepoDefaults> {
  const res = await fetch(REPO_DEFAULTS_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseRepoDefaults(await res.json());
}

/**
 * Fill the draft's blanks. `portableParent` is the folder holding a portable
 * copy: the repos go in its `repos/` and the site in its `site/`, as in Docker.
 */
export function applySetupDefaults(
  draft: SetupDraft,
  defaults: RepoDefaults,
  portableParent: string | null,
): void {
  const repos = Object.values(draft.repos);
  if (portableParent && repos.every((r) => !r.path.trim())) {
    draft.parent = join(portableParent, 'repos');
    const folders = flatRepoFolders(draft.parent);
    for (const { id } of SOURCE_REPOS) draft.repos[id].path = folders[id];
  }
  if (portableParent && !draft.siteDeployFolders.some((f) => f.trim()))
    draft.siteDeployFolders = [join(portableParent, 'site')];
  for (const info of SOURCE_REPOS) {
    const repo = draft.repos[info.id];
    const found = defaults[info.id];
    if (!found || repo.url.trim()) continue;
    repo.url = found.url;
    if (info.downloadable && found.download !== undefined)
      repo.download = found.download;
  }
}
