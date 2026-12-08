/**
 * lib/services/setup-defaults.ts — what a first run starts from when nothing
 * is set yet: the repo links from a gist, and for a portable copy or Docker,
 * folders next to the app.
 *
 * INTENT
 *   The links live in a gist, not the app, so they can follow the mirrors
 *   when they move without a release. The gist also names the Foundry
 *   importer (state/radioactive) and links the custom fonts
 *   (deploy-modules/custom-fonts). Defaults only fill blanks: a saved
 *   setup, a typed value or a checkout's own remote always wins.
 */
import { SOURCE_REPOS, flatRepoFolders } from '#lib/data/index.ts';
import { join } from '#lib/fs/path.ts';
import type { SourceRepoId } from '#lib/data/index.ts';
import type { SetupDraft } from './setup-service';

export const REPO_DEFAULTS_URL =
  'https://gist.githubusercontent.com/grapitygrape/191701a242dd79da26d1451c002cc743/raw/config.json';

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

/**
 * The gist's `radioactive`: the name to show for the Foundry importer the app
 * calls Neptunium. Null when missing or not a plain name, so the gist can't
 * put markup or a sentence on every page.
 */
export function parseRadioactive(raw: unknown): string | null {
  const value = (raw as { radioactive?: unknown } | null)?.radioactive;
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!/^[\p{L}][\p{L}\p{N} '-]{0,39}$/u.test(name)) return null;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The whole defaults gist, parsed. */
export async function fetchDefaults(): Promise<unknown> {
  const res = await fetch(REPO_DEFAULTS_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchRepoDefaults(): Promise<RepoDefaults> {
  return parseRepoDefaults(await fetchDefaults());
}

/**
 * Fill the draft's blanks. `portableParent` is a portable copy's own folder
 * (where the exe is): the repos go in its `repos/` and the site in its
 * `site/`, as in Docker.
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
