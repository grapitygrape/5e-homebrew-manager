// Generated copy of 5etools-rebuild src/reward/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/resolve.ts — raw reward data into the records the rewards page
 * and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.reward, one file, no post-processing; src/core/page-records.ts).
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedReward = PageRecord;

/** data/rewards.json, or any file with an `reward` array. */
export interface RewardFile {
  reward?: Rec[];
  _meta?: Rec;
}

export interface RewardResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewRewardOptions extends RewardResolveOptions {
  /** The site's file (data/rewards.json), for `_copy` bases. */
  site?: RewardFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: RewardFile[];
}

/** The site's rewards, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveRewards(
  data: RewardFile,
  opts: RewardResolveOptions = {},
): ResolvedReward[] {
  return resolvePageRecords(data.reward ?? [], 'reward', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's rewards. */
export function resolveBrewRewards(
  brew: RewardFile,
  opts: BrewRewardOptions = {},
): ResolvedReward[] {
  return resolvePageRecords(brew.reward ?? [], 'reward', {
    fallback: filesFinder('reward', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
