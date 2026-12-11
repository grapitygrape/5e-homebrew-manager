/**
 * Source Data's table wording: repo names, versions, modes and what the next
 * Prepare does, from the backend's plan for each repo.
 */
import type {
  RepoStatus,
  RepoUpdateMode,
  UpstreamCheckReport,
} from '#lib/api/index.ts';
import { formatLocalDate, plural } from '#lib/util.ts';

// Git timestamps are Unix seconds. (Not imported from the page state, which
// imports isStale from here.)
const formatGitDay = (seconds: number): string =>
  formatLocalDate(seconds * 1000);

const TITLES: Record<string, string> = {
  '5e': '5etools site',
  '5etools-utils': 'Brew schemas',
  '5e-homebrew': 'Partnered brews',
  '5e-img': 'Site images',
  'homebrew-img': 'Homebrew images',
};

export const repoTitle = (id: string): string => TITLES[id] ?? id;

export function versionText(
  version: string | null,
  timestamp: number | null,
): string {
  if (version) return `v${version.replace(/^v/, '')}`;
  if (timestamp) return formatGitDay(timestamp);
  return '—';
}

const MODE_LABELS: Record<RepoUpdateMode, string> = {
  supported: 'Supported',
  pinned: 'Pinned',
  latest: 'Latest',
  follow: 'Follows the site',
};

export function currentMode(repo: RepoStatus): RepoUpdateMode | null {
  const kind = repo.nextPrepare.kind;
  if (kind === 'followSiteVersion' || kind === 'followSiteDate')
    return 'follow';
  if (kind === 'notDownloaded') return null;
  return kind;
}

export function modeChoices(
  repoId: string,
): { value: RepoUpdateMode; label: string }[] {
  const modes: RepoUpdateMode[] =
    repoId === '5e'
      ? ['supported', 'pinned', 'latest']
      : repoId === '5etools-utils' || repoId === '5e-homebrew'
        ? ['follow', 'pinned', 'latest']
        : ['pinned', 'latest'];
  return modes.map((value) => ({ value, label: MODE_LABELS[value] }));
}

export interface PrepareLine {
  text: string;
  tone: 'plain' | 'warn';
}

const plain = (text: string): PrepareLine => ({ text, tone: 'plain' });
const warn = (text: string): PrepareLine => ({ text, tone: 'warn' });

function planLine(repo: RepoStatus): PrepareLine {
  const next = repo.nextPrepare;
  const label = versionText(next.targetVersion, next.targetTimestamp);
  const isSite = repo.id === '5e';
  switch (next.kind) {
    case 'supported':
      return plain(
        next.atTarget ? `Stays on ${label}` : `Updates to ${label}`,
      );
    case 'pinned':
      if (next.atTarget) {
        const at = next.targetCommit
          ? label
          : versionText(repo.packageVersion, repo.commitTimestamp);
        return plain(`Stays on ${at}`);
      }
      // Prepare checks out 5e's pin, but only skips the pull for the others.
      return isSite
        ? plain(`moves back to ${label}`)
        : warn('moved off its pin by hand; Prepare uses it as it is');
    case 'latest':
      if (next.newerCount === 0) return plain('Up to date, won\'t change');
      return isSite
        ? plain(`Updates to ${label}`)
        : plain(
            `Updates and gets ${next.newerCount} newer ${plural(next.newerCount, 'change')}`,
          );
    case 'followSiteVersion':
      return plain(
        next.atTarget
          ? `Stays on ${label} to match the main site`
          : `Updates to ${label} to match the main site`,
      );
    case 'followSiteDate':
      return plain(
        `Updates to the site's date (${next.targetTimestamp ? formatGitDay(next.targetTimestamp) : '—'})`,
      );
    case 'notDownloaded':
      return plain('Not downloaded');
  }
}

export function nextPrepareLines(repo: RepoStatus): PrepareLine[] {
  if (!repo.path) return [warn('Not set. Choose its folder in Settings.')];
  if (!repo.exists) return [warn('No checkout. Download it from Setup.')];
  // No line for 5e's changed files: after a Prepare they're the applied
  // customizations, which the next Prepare resets and applies again.
  return [planLine(repo)];
}

export function formatAgo(seconds: number, nowSeconds: number): string {
  const ago = nowSeconds - seconds;
  if (ago < 60) return 'just now';
  if (ago < 3600) return `${Math.floor(ago / 60)} min ago`;
  if (ago < 86400) return `${Math.floor(ago / 3600)} h ago`;
  return formatGitDay(seconds);
}

export const STALE_AFTER_SECONDS = 1800;

export const isStale = (
  report: UpstreamCheckReport | null,
  nowSeconds: number,
): boolean => !report || nowSeconds - report.checkedAt > STALE_AFTER_SECONDS;
